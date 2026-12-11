# Entitlements, overrides, data and backend (deliverables D and G)

Status: Draft
Owner: Web platform with billing and harness review
Last updated: 2026-12-10

This file is deliverables D and G of the set in `control-plane.md`. That file's layers, precedence,
glossary and cross-cutting rules 1 to 9 bind this one. Nothing here is built. Code facts were read
from source on 2026-12-10, and none was run.

Where other documents take over:

- **F, `testers-and-experiments.md`.** Testers, the release role of groups, consent semantics and
  exposure semantics.
- **E, `wallet-and-resets.md`.** Balances, ledger semantics, resets, boosts and the `period`
  bucket. Section 2 gives only their physical tables.
- **C, the permission matrix in `staff-roles.md`.** Who may do what, and what needs a second
  approver (rule 6).

**Ownership.** Two registry entries touch this area today:

- `shared-ownership.json` names `BillingPlanCapability` in `billing-catalog.ts` as the owner of the
  entitlement vocabulary.
- `concept-registry.json` has `subscription`, projected by `subscription-entitlement.ts`.

No registry has an owner for overrides, groups, complimentary plans, admin operations or the
structured audit record. That is an ownership gap, and this document fills it. Section 8, step 3
adds the registry rows.

## 1. The resolver

### 1.1 Contract

One server module, a new `entitlements` folder in `apps/web/lib/server` (proposed), exports:

```ts
resolveEntitlements(input: {
  db: DatabaseAdapter;
  userId: string;
  context: { surface; clientVersion; workspaceId; country; region; deviceClass?; os?; internalStaff? };
  purpose: 'enforce' | 'display' | 'staff_explain' | 'unattended';
  accountState?: AccountStatus; // passed by api-auth when it has already read it in this request
}): Promise<EntitlementSnapshot | { status: 'unverifiable'; inputs: string[] }>
```

The snapshot is immutable and answers synchronously, so the check sites stay synchronous.

| Method                                       | Returns                                                                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `account()`                                  | state (active, suspended, banned, erased) and the layer 2 decision                                                                                                     |
| `plan()`                                     | paid tier, complimentary tier and source, effective tier, catalog version                                                                                              |
| `model(key)`, `provider(id)`, `feature(key)` | `{ allowed, layer, reason, floor, budgetRuleId }`; `floor` is the lowest plan that would allow it; `budgetRuleId` names the above-plan rule that admission must charge |
| `limit(key)`                                 | `{ value, layer, ceiling, budgetRuleId }`                                                                                                                              |
| `subtraction()`                              | plain lists of denied models and providers, serialisable into a durable turn                                                                                           |
| `explain(key)`                               | the chain of layers that produced the answer, each with rule id, actor, date, expiry and reason                                                                        |
| `version`                                    | a hash of the input revisions; the capability handshake's version                                                                                                      |

Option keys come from a closed vocabulary (2.1). The pure functions in `billing-catalog.ts`,
`model-catalog.ts` and `managed-usage-limits.ts` stay as the layer 4 defaults. The compiled catalog
stays the ceiling for what may be named.

### 1.2 Computation order

Precedence is the layer table in `control-plane.md`. Computation runs in a different order, because
the effective plan and group membership are inputs to flag evaluation.

1. **Account state, layer 2, inside the resolver.**
   - The resolver reads `profiles.account_status` through `accountAccessDecision`
     (`apps/web/lib/auth/account-lifecycle.ts:44`), plus the erasure tombstone, on every call.
   - Nothing is cached. `api-auth.ts` may pass its own read from the same request, to save a second
     read.
   - Every caller that has no `api-auth` in front of it gets the same answer from the resolver:
     - scheduled and unattended runs, which claim work with `ownerMayRunUnattendedSql` (12 files)
       and then resolve at each step;
     - Slack turns (`slack-assistant-turn.ts`, which reads no account state itself);
     - managed admission for account calls (`managed-cloud-routing/admission.ts`).
2. **Effective plan.**
   - `resolveEntitlementBundle` (`entitlement-resolution.ts:760`) returns the paid, seat or own row.
   - The complimentary rule in 2.4 is then applied. It generalises the test-account branch
     (`:666-724`); it is not a second plan owner.
3. **Group memberships (2.3).**
4. **Flags and global restrictions, layers 1 and 3.**
   - `FlagSubject` (`evaluate-flags.ts:12`) is built with the effective plan and the new
     `groupIds`.
   - Definitions come from one **strict** read: `getActiveFlagDefinitions(now, { failClosed: true })`.
     On failure it keeps `heldStrictDefinitions` (`flag-store.ts:122`).
   - The resolver never uses the non-strict read. That read returns `[]` on failure
     (`flag-store.ts:230-232`), which silently reopens every kill switch. `/api/me` uses that read
     today (`readKillSwitchGate(flagSubject)`, `app/api/me/route.ts:253`). It is display-only
     there, but it moves to the strict read in step 8.
   - Mandatory restrictions come from `mandatory-restrictions.ts`.
   - So do the product-wide controls in section 4.
5. **Rules, layers 5 to 7.**
   - Plan cells come from `entitlement_rules`.
   - Free cells come from `free_usage_controls` (2.1).
   - Group rules, then account rules. Restrictions are account denials (rule 9).
6. **Workspace policy, layer 8.** `readModelPolicy` (`model-policy-service.ts:57`) and
   `workspaceDisabledCapabilities`.
7. **Compose by precedence.**
   - Layers 1 to 3 only remove.
   - Within layers 4 to 7, the most specific value wins, and a denial beats a grant at equal
     specificity.
   - When two groups `set` different values for one limit, the lower wins. It is listed as a
     conflict.
   - An account-level `set` beats any group value.
   - Layer 8 only removes or lowers.
   - An above-plan rule whose grant budget is spent stops adding (2.6).

### 1.3 Which way a failure falls

A layer that only adds is not applied when it cannot be read. A layer that can remove makes the
answer unverifiable, and enforcement refuses.

| Input unreadable                 | Result                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Account state                    | refused                                                                                                                                                      |
| Strict flag read                 | the held set while it is under 30 s old; then unverifiable (rule 10)                                                                                         |
| Complimentary plan, grant budget | not applied; own plan stands                                                                                                                                 |
| Memberships                      | group grants not applied; unverifiable if any active group carries a denial; every flag whose rule names a group is unverifiable and served as off (rule 10) |
| Rule store or holder index       | held snapshot up to 45 s old, with expiry re-checked against the clock; then unverifiable. Never treated as empty                                            |
| Workspace policy                 | refused (`MODEL_POLICY_UNAVAILABLE`, exists)                                                                                                                 |
| Free program row                 | Free request refused (`controls_unavailable`, exists)                                                                                                        |

Today's test-account index falls back to an empty set (`entitlement-resolution.ts:648`). That is
safe only because that layer can only add, so the new holder index does not copy it. A load whose
`entitlement_store_revision` is lower than the one held comes from a stale replica, and is
discarded.

### 1.4 Caching

Nothing in layer 2 is cached, and no composed answer is cached across requests. Only the rule
tables are cached, per instance:

| Cache                                                                          | Time to live                  |
| ------------------------------------------------------------------------------ | ----------------------------- |
| Plan rules                                                                     | 15 s                          |
| Group rules and states                                                         | 15 s                          |
| Holder index: accounts with any account rule, complimentary plan or membership | 15 s                          |
| Holder detail                                                                  | per request, for holders only |

The holder index is the test-account index pattern (`OVERRIDE_INDEX_SQL`, `:621`). One load is in
flight at a time. Every write clears the writing instance's caches and bumps
`entitlement_store_revision` in its transaction.

### 1.5 Seats, Local and BYOK

- **Seats (new behaviour).** Today a seat applies whenever the account has no paid row of its own.
  "Higher" is measured on `SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER`, and team and individual plans are
  never compared. Proposed:
  - a complimentary plan applies to a seated member only in requests with no active workspace;
  - in a workspace request, the seat plan stands.

  This is the one place where the resolver changes today's plan answer, and it needs its own tests.

- **Local and BYOK (rule 11).** An own `local-only` or `byok` row wins. The writer refuses any
  Managed Cloud grant to such an account: a complimentary plan, a `model:` or `provider:` grant, or a
  `default:model` cell naming a Managed Cloud model. This keeps Local and BYOK traffic from moving
  to Managed Cloud (AGENTS.md section 6). Group grants skip these members at read, and say so in
  `explain`.

## 2. Entities and proposed migrations

Each migration takes the next free number at implementation time and is append-only. Every table:

- has row-level security forced with no policy (service connection only, like `platform_settings`
  0472);
- is registered in the deletion manifest, the retention matrix and the RLS guard.

Account-scoped rows are personal data. Account deletion removes them through a dedicated purge
function, the only path the history triggers admit.

### 2.1 Option vocabulary (contracts-types)

A new module, `entitlement-options.ts` in `packages/contracts/types/src` (proposed), is pure. It lists:

- every option and its kind;
- each plan's default, derived from the catalogs and never restated;
- three markers: `grantable`, `raisable` and `safety`.

| Key form                                                             | Default from                                                                                           |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `model:<model key>`                                                  | `canAccessModelForSubscriptionTier`                                                                    |
| `provider:<provider id>`                                             | managed providers in the catalog                                                                       |
| `feature:<capability>`                                               | `BILLING_PLAN_CAPABILITY_TIERS`, `canUseCloudComputer`, `planIncludesAgiCode`                          |
| `limit:<name>`                                                       | `BILLING_PLAN_PRODUCT_LIMITS`, `getPlanFeatureCountLimits`, `FREE_DAILY_CAPS`, `getPlanChatContext`    |
| `limit:allowance.<bucket>`                                           | `managed-usage-limits.ts` per catalog version; buckets `session`, `weekly`, `weeklyFlagship`, `period` |
| `limit:model:<model key>:<bucket>`, `limit:model:<model key>:effort` | none today; per-model quota and effort cap                                                             |
| `listing:model:<model key>`                                          | display only: listed or hidden (still usable by name)                                                  |
| `default:model`                                                      | preference, never access; must be inside the allowed set                                               |

- **New models and providers.** They enter from the compiled catalog, so they need no schema or
  console change.
- **Dangling keys.** A key whose model left the catalog decodes to nothing and is listed as
  dangling.
- **Safety options.** These are refused by every writer: kill switches, mandatory restrictions,
  account status, residency, zero retention, no-training and age rules.
- **Plan-only features.** `feature:team_admin` and `feature:enterprise_controls` follow the plan
  and are never granted.

**The Free program owns its Free cells.** Free × `provider:*` and the seven Free features are read
from and written to `free_usage_controls`, never to `entitlement_rules`. The writer refuses
`(plan, free)` rows for these keys.

| Option key                 | Free feature |
| -------------------------- | ------------ |
| `feature:managed_chat`     | `chat`       |
| `feature:background`       | `background` |
| `feature:web_search`       | `search`     |
| `feature:image_generation` | `image`      |
| `feature:voice`            | `voice`      |
| `feature:sandbox`          | `sandbox`    |
| `feature:places`           | `places`     |

This mapping is inferred: five of these keys are not `BillingPlanCapability` values today.

**Rollout waves.**

| Options                                                                                                                           | Wave                  |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Switch a model, provider or feature off for a plan; account and group denials, including restrictions                             | 1                     |
| Account and group grants above the plan: a model the plan lacks, a feature, a higher limit, with expiry and grant budget (rule 2) | 1                     |
| Plan counts and quotas                                                                                                            | 2                     |
| Plan buckets, context, Auto's quality ceiling, effort                                                                             | 3                     |
| Giving a whole plan more than its default                                                                                         | founder decision      |
| Prices, trials, contract terms, SSO, SCIM                                                                                         | billing; never a cell |

### 2.2 `entitlement_rules` (layers 5 to 7)

| Column                                                    | Constraint                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                      | uuid, primary key                                                                                                                           |
| `scope_kind`, `scope_id`                                  | `plan` (a billing tier), `group` (a group id) or `account` (a user id)                                                                      |
| `option_key`                                              | key pattern check; vocabulary check in the app                                                                                              |
| `effect`                                                  | `grant`, `deny` or `set`; `set` requires `value` (jsonb)                                                                                    |
| `source`                                                  | `staff`, `restriction`, `tester_program`, `automation` or `support`                                                                         |
| `term`, `starts_at`, `expires_at`                         | `permanent` if and only if `expires_at` is null                                                                                             |
| `above_plan`                                              | true when a grant or `set` exceeds the scope's plan default. Check: `above_plan` implies `expires_at is not null and budget_id is not null` |
| `budget_id`                                               | references `grant_budgets`                                                                                                                  |
| `reason`, `created_by`, `created_at`, `operation_id`      | required                                                                                                                                    |
| `revoked_at`, `revoked_by`, `revoke_reason`, `supersedes` |                                                                                                                                             |

- **Indexes.** A partial unique index on `(scope_kind, scope_id, option_key) where revoked_at is
null`. Others on `(scope_kind, scope_id)`, `(option_key)` and `(expires_at)`, all over live rows.
- **History and rollback.** A trigger refuses delete, and refuses every update except a single
  revoke. An edit is a revoke plus an insert. Undo is a revoke. A plan batch is undone by the
  inverse batch built from its own rows.
- **Restrictions (rules 9 and 12; the data model for CP-ACC-06).** "Restrict" writes account
  `deny` rows with `source = 'restriction'`, a reason and an optional expiry. Suspension and ban
  stay in `account_status`.
  - Only holders of the matrix's restrict capability create, replace or lift a restriction.
  - The writer refuses a revoke or `supersedes` of a restriction-sourced deny by anyone else.
  - A group grant never lifts one, because an account denial is more specific.
- **Tester groups.** They hold temporary rules only (F section 7). Permanent rules sit on accounts,
  plans or `internal` groups.
- **Revision.** `entitlement_store_revision` is one bigint row, bumped by every write to this table,
  the group tables, `complimentary_plans` and `grant_budgets`.

**Why not flag rows or registry settings.** `README.md` and `runtime-routing.md` reject a second
owner of runtime configuration. That stands for releases and routing, which stay in flags. An
entitlement is a different concept (principle 4). Flags also cannot carry per-cell scope, term,
history or model keys (`README.md` lines 170 to 173). The registry caps a stored list at 240
characters (`settings-definitions.ts:122`).

### 2.3 Groups, memberships and segments (shape from F section 1)

- **`account_groups`.**
  - `id`; `name` (unique on `lower(name)`); `purpose` (internal, private beta, experimental, early
    access, power users, external, feature cohort, system).
  - `state` (draft, active, paused, archived); a paused or archived group grants nothing.
  - `linked_flag_key`; `organization_id`; `default_term_days`.
  - `segment_id` and `max_members` for dynamic groups. `max_members` is required, and must be
    approved, before a dynamic group may carry a complimentary plan or credits (rule 1).
  - `version`.
- **`account_group_members`.**
  - group, user (references profiles); source (staff, invitation, automation, segment sync,
    import, self); actor; reason; `starts_at`, `ends_at`, `ended_at`; `consent_id`; `operation_id`.
  - A partial unique index on `(group_id, user_id) where ended_at is null`, and the hot index on
    `(user_id) where ended_at is null`.
  - Expiry is judged by the database clock when read.
- **System groups.** Their members are resolved, never copied:
  - the early-access cohort (`early_access_cohort_members`);
  - **organisation-bound groups**, whose members are an organisation's seated members. These carry
    staff-set Enterprise overrides at layer 6.
- **Joining a group counts as receiving its grants (rule 1).** One function,
  `checkMembershipGrant(actor, group, accounts)`, runs on every membership write: the API, bulk
  operations, dynamic-group sync and automations. It:
  - expands the group's live rules, complimentary plan and grant budget;
  - requires the actor to hold every capability those grants need, per the matrix. For a sync or
    automation, the actor is the rule's creator, re-checked at each run;
  - counts their value (complimentary account-days, above-plan budget share, credits) toward the
    approval thresholds.

  The reverse holds too. Adding a rule to a group that has members is a grant to every member, so
  it is a class 3 bulk change, previewed with the member count.

- **`segments`.**
  - `id`, `name`, `definition` (an AND/OR tree over a whitelisted field vocabulary owned by the
    directory query), `schema_version`, `version`.
  - A segment is evaluated only when staff or a run use it, and is frozen on each run (rule 3). It
    never grants, and never targets a flag directly.

### 2.4 `complimentary_plans`

| Column                                              | Constraint                                                |
| --------------------------------------------------- | --------------------------------------------------------- |
| `user_id` or `group_id`                             | exactly one                                               |
| `plan_tier`                                         | `basic`, `pro`, `max` or `max_15x`                        |
| `starts_at`, `expires_at`                           | `expires_at` not null and later than `starts_at`          |
| `source`                                            | `staff`, `tester_group`, `test_account` or `compensation` |
| `reason`, `granted_by`, `revoked_*`, `operation_id` |                                                           |

**Rule.** The effective plan is the highest active of the paid plan and every complimentary plan.
Among several complimentary plans, the earliest-ending one runs out first.

**Ending (rule 13).** A complimentary plan is not budget-limited. It ends only at its expiry, or
when the CEO revokes it, and the account is notified either way. Its cost is still tracked as
funding class `complimentary` (2.10).

- **Usage buckets.** They read the current catalog version.
- **The `period` bucket.** For a complimentary plan on an unpaid account, the period is anchored
  at the plan's start, as `wallet-and-resets.md` section 4.4 defines.
- **No billing records.** Nothing is written to `subscriptions`, Stripe, a store, an invoice or
  revenue. A guard stops billing modules importing this table.
- **Test accounts.** Live `test_accounts.plan_override` rows are copied with
  `source = 'test_account'`. The "not a real customer" check and the monthly-ledger exemption
  (`servesTestAccountWithoutMonthlyLedger`) stay with that source.

### 2.5 Flags

As F section 3 specifies:

- `FlagConditions.groups`, `FlagSubject.groupIds` and a `group` override subject are added;
- the evaluator stays pure;
- flags target groups (static or dynamic), never segments.

### 2.6 `grant_budgets` (rule 2)

Columns:

- scope: a group or an account rule (never a complimentary plan, rule 13);
- `period_start`, `period_end`;
- `ceiling_microusd` and `committed_microusd`, with a check that committed is at least 0;
- `per_member_ceiling_microusd`;
- `alert_pct`.

This is the 0390 pattern: `usage_limit_promotions.cost_ceiling_microusd` with `committed_microusd`.
Admission charges the budget whenever a turn relies on an above-plan rule (`budgetRuleId`):

1. It reserves the estimate after taking `managed-usage:<user>`, locking the budget row
   `for no key update`, which is E's lock order.
2. Settlement adjusts the reservation to the actual cost.
3. At the ceiling, the rule stops adding. The account falls back to its plan, `explain` says
   "budget reached", and staff are alerted at `alert_pct`.

Cost events of these turns carry the funding class `tester_grant` (2.10).

### 2.7 Wallet tables (semantics in E; separate ledgers, rule 4)

- **Credits.**
  - `credit_lots`: purchased and granted lots.
  - `credit_entries`: append-only, signed microUSD, with E's credit kinds. Unique on
    `(account_id, idempotency_key)`.
- **Banked resets.**
  - `banked_reset_lots`.
  - `banked_reset_entries`: append-only, signed whole resets, with E's banked kinds. Unique on
    `(account_id, idempotency_key)`.
- **No shared table.** No table holds both units.
- **Existing tables.** `bonus_credit_grants`, `expiring_credit_purchases` and
  `usage_limit_promotion_grants` remain as caches written in the same transaction.
- **`usage_reset_events`.** Columns: account, buckets, `effective_at`, source, idempotency key.
  Admission reads the newest floor per bucket under the account lock.
- **`allowance_boosts`.** Columns: account or group, bucket, amount, `ends_at`, idempotency key.

Reset policies are automations (2.8).

### 2.8 Operations and automations on `apps/web/lib/jobs` (rule 3)

There is one scheduler. Bulk operations, single-account staff actions, automations, reset policies
and scheduled grants all run as `background_jobs` through `enqueueJob`
(`apps/web/lib/jobs/job-service.ts:231`) and the drain (`job-drain.ts:209`).

| Table                      | Content                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admin_operations`         | `id` (the operation id, minted at confirm); kind; params and `params_hash`; actor, role and scope; reason; state (`draft`, `previewed`, `awaiting_approval`, `running`, `succeeded`, `partially_failed`, `failed`, `cancelled`); frozen-list hash and count; `dry_run`; `approval_id`; `compensates_operation_id`, set only on a compensation; `automation_run_id` |
| `admin_operation_accounts` | primary key `(operation_id, user_id, action)`; version seen at preview; state (`applied`, `skipped`, `failed`, `cancelled`); reason; result; attempt                                                                                                                                                                                                               |
| `automations`              | id; version; kind (`rule`, `reset_policy`, `scheduled_grant`, `dynamic_group_sync`); trigger (time, event, threshold, membership); schedule (rule and IANA zone); scope (account, group, plan list, segment); actions; creator; approver; enabled                                                                                                                  |
| `automation_runs`          | `automation_id`, `version`, `occurrence_at`, unique per `(automation_id, occurrence_at)`; frozen list goes to `admin_operation_accounts`                                                                                                                                                                                                                           |

- **New job kinds.** `admin_operation`, which processes one chunk, and `automations_due`. Their
  handlers are registered in `job-handlers.ts`.
- **Job keys.** Each `enqueueJob` call uses `operation:<id>:chunk:<n>` as its idempotency key.
- **Account keys.** Every per-account effect uses `job:<operation id>:<account id>:<action>`
  (rule 5).
- **Retries.** A retry is a new attempt of the same operation. It keeps the operation id, so it
  reuses those keys. The same key with a different body is refused with 409. A compensation is a new
  operation that names the one it compensates.
- **Group-carried grants.** An effect a group carries to its members is keyed by
  `(group id, grant version, account id)`. Re-syncing or re-adding a member never grants the same
  version twice, and a new grant version applies once.
- **Missed runs.** They are caught up once, for the latest occurrence only.
- **One code path.** Each account step calls the same `applyEntitlementChange(tx, account, change,
key)` as the single-account route. A single-account action is an operation of one account.

### 2.9 `admin_audit_records` (CP-AUD-01 to 03)

| Column                               | Content                                                        |
| ------------------------------------ | -------------------------------------------------------------- |
| `seq`                                | bigint identity                                                |
| `occurred_at`                        | database time                                                  |
| actor                                | user, role and scope, or automation and version, or system job |
| `action`, `target_kind`, `target_id` | what was done, and to what                                     |
| `before`, `after`                    | jsonb; entitlement values only, never conversation content     |
| `reason`                             |                                                                |
| `result`                             | `applied`, `refused` or `failed`                               |
| ids                                  | request, step-up, approval and operation ids                   |
| `prev_hash`, `hash`                  | `hash` is `sha256(prev_hash ‖ canonical row)`                  |

- **Write path.** Rows are written only by a `security definer` insert function, in the change's
  transaction. Refusals are recorded too.
- **Ownership.** The table is owned by a dedicated role that the application's service connection
  is not. The trigger refuses update and delete with no owner exemption. Retention pruning runs
  under that role and first writes a checkpoint record carrying the chain head. Together these
  close STAFF-AUDIT-OWNER-MUTABLE-01.
- **Verification.** A daily job verifies the chain, and the head hash goes into the digest.
- **Existing log.** `security_audit_logs` keeps its security events.

### 2.10 Exposures, consent, revenue and margin

- **Experiment exposures (`experiment_exposures`, semantics in F section 4).** Columns: experiment
  or flag key, arm, user, surface, app version, `exposed_on`, `first_at`. Unique per
  `(experiment, arm, user, exposed_on)`. Append-only.
- **Tester consents (`tester_consents`, semantics in F section 1).** Columns: user, group,
  membership, text version, surface, `consented_at`, `withdrawn_at`. Append-only.
- **Cost events (`provider_cost_events`).** `surface` and `feature` already exist (0180, lines
  45 to 50). Writers that leave them empty are counted as data-health defects (CP-ANL-07). The
  `funding_class` check gains `complimentary` and `tester_grant`.
- **Revenue events (`account_revenue_events`, new, billing-owned).** These are written by the
  Stripe and store webhooks and by credit purchases:
  - user; `occurred_at`; kind (subscription charge, credit purchase, refund, dispute, store fee);
    signed `amount_cents`; currency and the conversion rate at the charge date;
  - plan; service period (yearly charges are spread over the months); seat share for Team;
  - a unique `source_ref`.

  This replaces the derived revenue basis (`SUBSCRIPTION_REVENUE_BASIS = 'derived_from_plan_price'`,
  `economics-summary.ts:29`). That basis is the cause of STAFF-CONSOLE-MONEY-MISMATCH-01.

- **Margin (`account_margin_daily`).** One row per account, day, surface and feature: revenue,
  cost by funding class, and whether the cost was reported or estimated. A nightly job materialises
  it, excluding staff and test accounts. CP-ANL-06 reads it. Staff see amounts and counts, never
  content.

## 3. Enforcement points

The server enforces, and clients only display the server's answer.

### 3.1 Server sites (apps/web unless noted)

| Category               | Sites                                                                                                                                                                                                                                                                                              | Change                                                                                                                                                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat models            | `request-processor.ts` around line 5955 (`switchedOff`)                                                                                                                                                                                                                                            | `subtraction()` joins `switchedOff`. A named denied model gets 403 `model_not_available` with `requiredTier` (exists, `:3775`); with no floor, 422 `model_route_unavailable` (exists). Server swaps never land on a denied model. Above-plan models charge their budget |
| Managed admission      | `managed-cloud-routing/admission.ts:338`; Slack, scheduled agents, the support agent, code review, project memory, scanned documents, ads classifier                                                                                                                                               | `ManagedCloudPolicySource.entitlements(account)` beside `killSwitches`                                                                                                                                                                                                  |
| Model access           | `canAccessModelForSubscriptionTier`: 20 non-test files, 11 of them in web, plus `packages/ai/routing/src/auto.ts`, `routing/src/model-availability.ts`, and contracts `model-catalog.ts`, `chat-context-budget.ts`, `cloud-code-agent-model.ts`; the Chrome, desktop and VS Code copies are in 3.2 | Web callers use `snapshot.model`. Routing takes the snapshot's allowed set as a request field. The contracts functions remain the defaults only                                                                                                                         |
| Failover, durable runs | `managed-failover.ts:627`; `cloud-agent-run-*`; `scheduled-agent-executor.ts`                                                                                                                                                                                                                      | Re-judged from held caches per hop. A run re-resolves (layer 2 included) at each step                                                                                                                                                                                   |
| Model lists            | `buildCatalogueEntries` (`model-catalogue.ts:357`); `/api/llm/v1/models`                                                                                                                                                                                                                           | Denied models are not included, with `floor` as the upgrade. Granted models are listed. `listing:` cells apply                                                                                                                                                          |
| Features               | `canUseBillingPlanCapability` (38 web files); `canUseCloudComputer` (3); `planIncludesAgiCode` (6); `assertCapabilityAvailable`; `freeFeatureAdmission`; workspace feature access                                                                                                                  | `snapshot.feature`                                                                                                                                                                                                                                                      |
| Limits                 | `plan-count-store.ts`, `plan-feature-count.ts`, `search-budget.ts`, `conversation-turn-admission.ts`, `e2b/runtime.ts`, `agent-home.ts`, `schedule-service.ts`, `user-connector-tools.ts`, `free-plan-entitlements.ts`, `voice-session-admission.ts`, `rate-limit.ts`, `managed-usage-policy.ts`   | `snapshot.limit`. Above-plan values charge their budget. A change never resets usage already counted                                                                                                                                                                    |
| Handshake              | `buildMeCapabilityHandshake` (`capability-handshake-service.ts:311`)                                                                                                                                                                                                                               | Built from the snapshot, with `version`                                                                                                                                                                                                                                 |

### 3.2 Client code that decides eligibility today

These files were found by `grep` for plan-decision functions on 2026-12-10. A few only label plans,
so the list is an upper bound.

| App        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop    | `src/constants/llm.ts`, `apps/desktop/src/services/desktopCloudEntitlements.ts`, `features/settings/DesktopCloudSettingsModal.tsx`, `CreditTopUp.tsx`                                                                                                                                                                                                                                                                                                                                                   |
| Chrome     | `side_panel.ts`, `cloud-bridge/managedModelPicker.ts`, `managedChatHandler.ts`, `computer-use/chatBrowserTools.ts`, `cloudAgentClient.ts`                                                                                                                                                                                                                                                                                                                                                               |
| VS Code    | `model-picker/modelConstants.ts`, `account-auth/planLabel.ts`, `planComparison.ts`, `core/commandSetup.ts`, `sidebar-webview/ChatStateManager.ts`, `data/usageMeter.ts`                                                                                                                                                                                                                                                                                                                                 |
| Mobile     | `chat.tsx`, `chat/[id].tsx`, `companion/index.tsx`, `settings/remote-control.tsx`; `features/`: `ChatInput.tsx`, `WorkModeSwitch.tsx`, `AddToChatSheet.tsx`, `contextWindowFull.ts`, `resolveMobileImageGenerationRequest.ts`, `resolveMobileVideoGenerationRequest.ts`, `imageCreationAvailability.ts`, `fastMode.ts`, `ProjectWorkTab.tsx`, `DrawerContent.tsx`, `Continuity*`, `settings/{capabilities,plans,cloud-usage,cloud-billing}`, `model-picker/service.ts` and `store.ts` (bundled catalog) |
| Web client | about 13 `features/**` files, for example `ChatComposerNew.tsx` and `agiwork-access.ts`                                                                                                                                                                                                                                                                                                                                                                                                                 |
| CLI (Rust) | `tier_cache.rs` (300 s), `model_catalog.rs`, `lib.rs`                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

**Guard.** A proposed `check:entitlement-call-sites` covers `apps/**` and `packages/**`:

- outside the resolver and the contracts defaults, any import of a plan-decision function fails;
- it starts from an allowlist of the files above, which each wave shrinks;
- a Rust check does the same for the CLI's tier literals.

Display-only labels move to the handshake's `plan()`.

### 3.3 Clients and staleness

- **Requests.** They carry `x-agi-capability-version`, a new name in `header-names.ts`.
- **Stale signal.** On a mismatch, the server answers `x-agi-capability-stale: 1`.
  `isMeCapabilityHandshakeStale` has no request-path caller today.
- **Refresh.** Clients refetch `/api/me` on that header, on focus, on any entitlement refusal, and
  at least every 5 minutes. The CLI drops its tier cache on the header.
- **What a stale client sees.** An older menu. The server refuses what it no longer allows.
- **Bundled catalogs.** Mobile and VS Code pickers move to the server list.

## 4. Product-wide controls (layer 1 or registry)

| Control                                          | Today                                                                                                                                   | Proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Maintenance or read-only mode, per app or region | `AGI_MAINTENANCE_WINDOW` deployment variable (`lib/server/service-notices.ts:209-211`)                                                  | Registry setting `service.maintenance` (window, mode `read_only` or `full`, surfaces, regions), with the variable as fallback. It is a layer 1 restriction: the gateway refuses writes, or everything, with the existing notice. The resolver marks write capabilities closed                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Minimum app version, per app                     | API contract floor `MINIMUM_SUPPORTED_API_CONTRACT_VERSION` (`api-gateway-policy.ts:53`); per-capability ranges in `version-disable.ts` | Registry settings `client.minimum_version.<surface>` and `client.recommended_version.<surface>`. The gateway answers `upgrade_required`, a state that already exists (`client-capability-manifest.ts:207`), and clients force or prompt an update. When a minimum is set, a native client that sends no version is refused (rule 10). A request counts as native when its credential proves a native surface: a developer token (CLI, IDE), a `chrome-extension://` authorised party, or a template surface claim (`free-chat-surface-policy.ts:39-61`). A web-minted session counts as web. The desktop shell carries the web credential, so it is told apart only once it mints its own surface claim (9.2) |
| Catalog on or off                                | kill switches for models, providers, routes and capabilities (exist)                                                                    | New kill-switch prefixes `connector.`, `skill.`, `plugin.`, decoded against their catalogs. Directory featuring and order are registry settings. The default model is a `default:model` cell                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Each control has a step-up and an audit record, can be undone, and is enforced on the server for
all six apps.

## 5. Conflict detection

Checks run at write time (shown in the preview), at `GET /entitlements/conflicts`, and daily.

| Condition                                                                                                      | Outcome                                            |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A grant or `set` on a `safety` option                                                                          | refused, 422 `safety_control_not_grantable`        |
| A grant on a suspended or banned account                                                                       | stored and shown as ineffective; layer 2 wins      |
| A grant under a kill switch, mandatory restriction, maintenance or minimum version, or on an unreleased option | warning "ineffective: layer N"                     |
| A grant shadowed by a more specific denial (a restriction included) or by workspace policy                     | warning naming the shadowing rule                  |
| A grant and a denial, or two `set` values, from two groups                                                     | denial wins, lower value wins; listed              |
| An above-plan rule without expiry or budget                                                                    | refused by the table check                         |
| A revoke or replacement of a restriction-sourced deny by a non-holder of the restrict capability               | refused (rule 12)                                  |
| Any Managed Cloud grant to a Local or BYOK account                                                             | refused (rule 11)                                  |
| A budget at or past its ceiling                                                                                | listed; the rule is inactive until the next period |
| A dynamic group that carries a complimentary plan or credits without an approved `max_members`                 | refused (rule 1)                                   |
| An actor lacking a capability that a membership's grants need                                                  | refused (rule 1)                                   |
| An expired, revoked or dangling rule                                                                           | ignored at read; listed                            |
| A limit below current use                                                                                      | warning with the account count                     |
| A plan cell that breaks a pricing-page promise, or turns off a plan's last model or its chat                   | typed phrase                                       |
| A whole plan raised above its default                                                                          | refused without the founder's decision             |

## 6. Admin and usage APIs

Who may call each endpoint, and which actions need approval, is set by the matrix in
`staff-roles.md` (rule 6). Capability ids marked "proposed" do not exist yet.

| Endpoint                                                                                      | Purpose                                                | Capability                      | Step-up class                              |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------- | ------------------------------------------ |
| `GET /api/admin/entitlements/accounts/{id}`, `.../explain?key=`                               | snapshot, plan versus overrides, chains                | `entitlements.read` (proposed)  | 0                                          |
| `GET /api/admin/entitlements/plans`                                                           | grid; Free cells through the Free program              | `plans.read` (exists)           | 0                                          |
| `POST /api/admin/entitlements/plans/changes`                                                  | staged batch with `expectedRevision`                   | `plans.manage` (exists)         | 3, `admin.plan_or_pricing_access` (exists) |
| `POST /api/admin/entitlements/rules`, `.../{id}/revoke`                                       | grant, deny, set or restrict                           | `entitlements.grant` (proposed) | 1, `admin.entitlement_change` (proposed)   |
| `POST/GET /api/admin/groups`, `.../{id}/members`                                              | groups and memberships, through `checkMembershipGrant` | `groups.manage` (proposed)      | 1, or 3 for bulk                           |
| `POST /api/admin/accounts/{id}/complimentary-plans`, `.../revoke`                             | complimentary plan                                     | per matrix                      | 2, `admin.plan_or_pricing_access`          |
| `GET/POST /api/admin/segments`, `.../{id}/preview`                                            | count, split by plan, sample ids                       | `groups.manage`                 | 0                                          |
| `POST /api/admin/operations`, `.../{id}/preview`, `/dry-run`, `/confirm`, `/cancel`, `/retry` | bulk operations (2.8)                                  | per action                      | 3                                          |
| `POST/GET /api/admin/automations`                                                             | automations and reset policies                         | per action                      | 3                                          |
| `GET /api/admin/entitlements/conflicts`                                                       | section 5                                              | `entitlements.read`             | 0                                          |
| `GET /api/admin/accounts/{id}/usage/breakdown`                                                | staff view, with provider cost (CP-ANL-07)             | account read                    | 0                                          |
| `GET /api/usage/breakdown`                                                                    | customer view on all six apps (CP-ACC-07)              | the customer                    | none                                       |

**One usage-breakdown function** serves both breakdown endpoints:

- **Parameters.** Bucket (`session`, `weekly`, `period`) or a date range; group by surface,
  category, model or day; a cursor.
- **Source.** `provider_cost_events` after the bucket's reset floor, labelled with the
  category definition in `packages/contracts/types/src/usage-vocabulary.ts` (extended).
- **Customer view.** Plan usage is shown as shares in percent only, with purchased credits in
  amounts. Free accounts get `{ upgradeOnly: true }` (OD-08).
- **Staff view.** Adds amounts and provider cost.
- **Unattributed events.** Events with no surface or feature form an "Unattributed" bar.
- **Freshness.** Every response carries a `refreshedAt` time.

**Writes.**

- Every write is an operation (2.8). Its body carries the operation id that the console minted at
  confirm, with the rule 5 per-account keys.
- A replay with the same body returns the stored result. One with a different body returns 409.
- Plan batches answer 409 on a stale `expectedRevision`.
- The audit record (2.9) is written in the change's transaction.
- Every route is mapped in `staff-capabilities.ts`, where unmapped means CEO only. Writes check CSRF.
- No response carries conversation content.

## 7. Propagation

| Path                                       | Worst case                                                                                                                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rule, group, complimentary or budget write | 15 s time to live plus a read; immediate on the writing instance                                                                                                                                         |
| Kill switches, group targeting in flags    | flag definitions are cached 30 s by default, configurable up to 300 s (`flag-config.ts:18`). Kill-switch definitions are pinned to at most 30 s (rule 10), so a larger cache setting never delays a kill |
| Product-wide controls                      | registry 15 s (`settings-registry.ts:47`), plus a read                                                                                                                                                   |
| A held snapshot during an outage           | at most 45 s, then unverifiable                                                                                                                                                                          |

The caches are independent, so the bound is under 60 s on every server instance. Instances share no
memory, so a time to live is used rather than pub/sub. Clients converge through the stale header,
and within 5 minutes at most. The CLI's 300 s tier cache bounds only what the CLI displays.

## 8. Migration path

1. **Decision record** (Web platform) in `docs/decisions/`.
2. **Vocabulary, handshake fields, header, usage category definition** (contracts-types). No
   behaviour change.
3. **Migrations** (database-compliance). The tables in section 2, and copying of the
   `test_accounts` overrides. Registry rows go into `concept-registry.json` and
   `shared-ownership.json`; then run `check:concept-registry` and `check:domain-ownership`.
4. **Structured audit with hash chain** (database-compliance, backend-services), before any new
   write route.
5. **Operations and operation-id minting on `lib/jobs`** (backend-services), before any write that
   uses them. Automations follow.
6. **Resolver in shadow mode** (backend-services). Strict flag read, held sets capped by age, layer 2
   inside, parity on the seeded Free, Basic, Premium, Max, Ultra, Team, Enterprise and test
   accounts. Divergence is logged and latency measured.
7. **Complimentary plans** (web-api-billing). On paid accounts first. Unpaid accounts follow once
   `wallet-and-resets.md` section 4.4's `period` cycle for complimentary plans ships. Test-account
   columns stop being read, and a later migration drops them.
8. **Wave 1** (backend-services, provider-routing, agent-harness):
   - models, providers, admission, failover, durable runs, lists;
   - denials and restrictions;
   - above-plan grants with budgets;
   - features site by site, with the guard allowlist shrinking.
9. **Handshake, stale header and refresh** on web-ui, desktop-frontend, chrome-extension, cli-app,
   mobile-app and vscode-extension; client eligibility moves to the handshake; mobile and VS Code
   pickers move to the server list.
10. **Groups, group targeting, dynamic groups**; tester consents and exposures, with F.
11. **Revenue events, margin table, usage-breakdown endpoint** (web-api-billing, backend-services).
12. **Product-wide controls** (section 4), including the version refusal for native clients.
13. **Waves 2 and 3**, after the founder's word.

## 9. Risks and open questions

### 9.1 Founder decisions

1. How far plan cells may move from the pricing and help pages (waves 2 and 3).
2. The size of the grant-budget ceilings: per group, per member and per account grant. Allowing
   the grants is decided (rule 2).
3. Whether a whole plan may get more than its default, and at what cost.
4. Whether a bucket override covers subscribers sold under every catalog version or only the
   current one.

### 9.2 Engineering questions

1. Whether platform `utility` calls obey plan model denials, or only kill switches.
2. The latency budget of resolving on every chat request, measured in step 5.
3. Mid-session refresh on surfaces that never refetch `/api/me` (unverified).
4. Whether a grant widens Auto's pool. Proposed: no; manual picking only.
5. How the desktop shell proves its surface, so that a minimum version applies to it (section 4).

### 9.3 Risks

- **Feature sites move over several releases.** Until they do, the guard allowlist is the register
  of sites that ignore overrides, and the console marks those cells "not yet enforced".
- **No real-database evidence.** Migrations 0470 to 0472 have none.

**Proposed known-flaws rows:**

- `MOBILE-VSCODE-BUNDLED-MODEL-CATALOG-01`, Medium. The mobile and VS Code pickers read a bundled
  catalog (`apps/mobile/src/features/model-picker/service.ts`, `store.ts`;
  `apps/extension-vscode/src/features/model-picker/modelConstants.ts`). Inferred from imports, not
  run.
- `ME-KILL-SWITCH-NONSTRICT-READ-01`, Low. `/api/me` reads kill switches non-strictly
  (`route.ts:253`), so a store fault reports closed capabilities as open. The display is wrong; the
  server still refuses.

## 10. Coverage of the founder's sections 8, 9 and 16

| Requirement                                                   | Where                                             |
| ------------------------------------------------------------- | ------------------------------------------------- |
| Model on or off globally, fallbacks, versions                 | kill switches; `runtime-routing.md`; family slots |
| Model by plan, group or account; restrict                     | 2.1, 2.2, 3                                       |
| One tester gets a model the plan lacks                        | above-plan grant with budget (2.2, 2.6)           |
| Default model, selector visibility, quotas, effort            | 2.1                                               |
| New providers and models without redesign                     | 2.1                                               |
| Effective access with reasons                                 | `explain` (1.1, 6)                                |
| Matrix per plan; plan versus overrides                        | 6                                                 |
| Allowances, resets, credits                                   | E; tables 2.7                                     |
| Complimentary and temporary upgrades; Enterprise overrides    | 2.4; organisation-bound groups (2.3)              |
| Central evaluation, server enforcement, no client eligibility | 1, 3, guard                                       |
| Reliable jobs, idempotent bulk, concurrency                   | 2.8, 6                                            |
| Immutable audit                                               | 2.9                                               |
| Cache invalidation, versioned configuration, rollback         | 1.4, 2.2, 7                                       |
| Margin, usage breakdown, product-wide controls                | 2.10, 6, 4                                        |

## Disagreements with `control-plane.md`

1. **Seats, Local and BYOK.** The layers say nothing about them. Section 1.5 is proposed as an
   addition.
2. **Limits.** "Most specific wins" needs two additions: a catalog-version scope for buckets, and
   lower-wins between groups.
3. **Groups.** The glossary calls a group a static list. System and organisation-bound groups
   resolve their members from existing tables instead.
