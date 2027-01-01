# Billing catalog migration: regional prices to the global USD catalog

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-24

The one-time move from price-id environment variables and regional prices to the
lookup-keyed global USD catalog (`docs/decisions/2026-11-28-global-usd-catalog.md`,
`docs/architecture/billing-and-pricing.md`). Stripe and Vercel steps are run by
the founder or the lead; nothing here is run by an agent. Identifiers below were
read from the account on 2026-11-28 (account `acct_1SgweG0zEfO6BZMh`, US, default
USD); re-read them with `--dry-run` before acting.

## 1. Order of operations

Safe before a deploy, because the running code ignores lookup keys and metadata
and the account default tax behaviour (`inferred_by_currency`) already treats an
unspecified USD price as exclusive:

1. Test mode: `STRIPE_SECRET_KEY=<test key> pnpm billing:stripe-sync --dry-run`,
   review, then run without `--dry-run`. Run `--dry-run` again: it must plan nothing.
2. Live mode: the same with the live key and `--live`. This sets `agi_*` lookup keys and `tax_behavior=exclusive` on seven
   existing USD prices, and stamps `agi_plan` / `agi_interval` on every price of
   the six plan products. It archives nothing and renames nothing unless asked.
3. Optional, any time after step 2: `--rename-products` renames the product
   display names "Pro" to "Premium" and "Max 20x" to "Ultra" (ids unchanged;
   the new name appears on future invoices and receipts).
4. Stripe Dashboard: Settings, Adaptive Pricing: turn it on for Checkout in test
   and live mode (the session also requests it).

Only together with the deploy of this code:

5. Deploy. The new code finds prices by lookup key; the old `STRIPE_PRICE_*`
   variables are ignored, and boot warns that they are still set.
6. Verify: `/api/health` billing healthy, and not `not configured`; `/api/pricing/localized` returns USD
   entries with `checkoutReady: true`; a test-mode checkout with
   `customer_email=test+location_IN@example.com` (and `_GB`, `_DE`, `_JP`, `_CA`,
   `_AU`) shows the local currency and tax; the webhook provisions it.

After verification only:

7. Remove the retired variables from Vercel Preview and Production (list in §3).
8. Optional: `--archive-retired` archives the retired prices no live subscription
   uses. Never delete a price or product.

### The removed Basic plan (D-2026-12-24-05)

`agi_basic_monthly` ($8) and the two older Basic prices below are no longer in the
catalog. The sync still knows them: it stamps them with the removed plan, so an
event on one gives Free, and it archives them with `--archive-retired` when no
live subscription uses one. A Basic price that a live subscription does use stays,
and the sync says so: cancel and refund that subscription first. The founder's
steps are in `audit/decisions/founder-actions.md`.

Checkout stays disabled (`STRIPE_CHECKOUT_ENABLED=false`) throughout; opening it
is a separate launch decision.

### Opening checkout

`false` in `STRIPE_CHECKOUT_ENABLED` locks the server closed, and `false` in
`NEXT_PUBLIC_CHECKOUT_ENABLED` is built into the pages. While either is set, the console
switch "Checkout and top-ups" changes nothing a buyer sees. When the founder has decided to
sell:

1. In the console, note what "Checkout and top-ups" shows. A stored "on" takes effect the
   moment the lock is gone, so turn it off first if the pages should open later.
2. Remove both names from the deployment's settings.
3. Build and deploy: a changed setting reaches only a new deployment.
4. Check that the pricing page still says checkout is closed.
5. Turn the console switch on. The server follows on the next request and the pricing page
   within about two minutes.

To close it at once, turn the same switch off. With neither name set and nothing stored,
checkout is closed.

## 2. Price identifiers (live)

Current catalog after step 2. Product ids are kept.

| Lookup key                 | Plan         | Price                                     | Product               |
| -------------------------- | ------------ | ----------------------------------------- | --------------------- |
| `agi_premium_monthly`      | Premium      | `price_1U5l270zEfO6BZMhjM6Nlfc8` ($20)    | `prod_V5wv2PZG40JjUr` |
| `agi_max_monthly`          | Max          | `price_1U5l2A0zEfO6BZMhpPOPj4Hw` ($100)   | `prod_V5wwg7hOuselQR` |
| `agi_ultra_monthly`        | Ultra        | `price_1U5l2G0zEfO6BZMhoxBPOIJK` ($200)   | `prod_V5ww4C2wFkTlxG` |
| `agi_team_monthly`         | Team         | `price_1U5l2N0zEfO6BZMhfM8jWhsG` ($25)    | `prod_V5wwlOG1Q8j0yX` |
| `agi_team_yearly`          | Team         | `price_1U5l2N0zEfO6BZMhU0yEntYu` ($240)   | `prod_V5wwlOG1Q8j0yX` |
| `agi_team_premium_monthly` | Team Premium | `price_1UOOgK0zEfO6BZMhIGPThDe6` ($125)   | `prod_VPD61HbOi1lVDF` |
| `agi_team_premium_yearly`  | Team Premium | `price_1UOOgL0zEfO6BZMhBDdXBP6J` ($1,200) | `prod_VPD61HbOi1lVDF` |

Historical prices, kept resolvable by their `agi_plan` / `agi_interval` metadata:

| Price                            | Was                            | Old lookup key        | Resolves to     |
| -------------------------------- | ------------------------------ | --------------------- | --------------- |
| `price_1U5l230zEfO6BZMhf7dQvc9Y` | Basic $7/month                 | `basic_monthly_usd`   | removed: free   |
| `price_1U5l230zEfO6BZMh1CkO4IWU` | Basic ₹399/month, GST included | none                  | removed: free   |
| `price_1UPdyq0zEfO6BZMhQ8OWJS9U` | Premium ₹1,999/month           | `pro_monthly_inr`     | pro monthly     |
| `price_1U5l270zEfO6BZMhYYS5Rz6H` | Premium $200/year (archived)   | `pro_annual`          | pro yearly      |
| `price_1UPdyr0zEfO6BZMh3G2GUTYf` | Max ₹9,999/month               | `max_monthly_inr`     | max monthly     |
| `price_1UPdys0zEfO6BZMhKDZTJjcs` | Ultra ₹19,999/month            | `max_20x_monthly_inr` | max_15x monthly |
| `price_1UPdys0zEfO6BZMhOrBZ4x8X` | Team ₹2,499/month              | `team_monthly_inr`    | team monthly    |
| `price_1UPdyt0zEfO6BZMhJ1flU3EJ` | Team ₹23,988/year              | `team_annual_inr`     | team yearly     |
| `price_1U5l2N0zEfO6BZMhME8IMLbs` | Team ₹1,999/month (archived)   | none                  | team monthly    |

The old keys `pro_monthly`, `max_monthly`, `max_20x_monthly`, `team_monthly`,
`team_annual`, `team_premium_monthly` and `team_premium_annual` are replaced on
their prices by the `agi_*` keys. Nothing in the application ever read a lookup
key before this change, so no webhook or report depends on the old keys.

Not touched: the archived Hobby, Pro and Max products (`prod_TeFM...`) and their
prices. They were never in the price variables; a webhook on one of them resolves
from the stored subscription row, as before. Test mode has the same shape; its
Ultra price carries `max_15x_monthly`, and its Enterprise and "Unmapped rehearsal
product" prices are left alone.

Promotion codes and coupons (5 active live codes, the $200 repeating and $20 once
coupons) are not changed. They apply to whichever price a checkout uses; review
the $200 repeating coupon as a margin exposure before launch.

## 3. Environment variables

Retired; nothing reads them. Remove from Vercel after step 6 every variable whose
name starts with `STRIPE_PRICE_`, and `PRICE_ID_OVERRIDES`
(`RETIRED_BILLING_ENV_VARS` in `apps/web/lib/validate-env.ts`).

Replacement: none. Prices are found by lookup key with the existing
`STRIPE_SECRET_KEY`, which also keeps test and live apart. Unchanged:
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
`STRIPE_CHECKOUT_ENABLED`, `NEXT_PUBLIC_CHECKOUT_ENABLED`, `STRIPE_PRODUCT_ENTERPRISE`.

## 4. Rollback

The migration deletes nothing, so every step reverses without losing a
subscription, payment or credit.

- **Code.** Redeploy the previous production deployment (`docs/runbooks/release-rollback.md`).
  It reads the `STRIPE_PRICE_*` variables, which is why they stay until step 7.
  If step 7 already ran, restore them from the values recorded before removal.
  The previous code still sees the reused prices under the same ids.
- **Stripe catalog.** Nothing needs reverting for the old code. To undo by hand:
  restore an old lookup key with `transfer_lookup_key`; metadata is inert;
  `tax_behavior=exclusive` cannot be set back to unspecified, and with the
  account's `inferred_by_currency` default it charges the same.
- **Archived prices.** Unarchive with `active=true`.
- **Ledger and credits.** Untouched by this migration; the catalog version 4
  allowance table stays for subscriptions sold under it.

## 5. Before migration 0442: stored plan keys

Run this read-only query against production before 0442
(`apps/web/db/neon/0442_canonical_plan_keys.sql`) ships. It changes nothing: it
runs in a read-only transaction and rolls back. It lists every stored plan key
that is not exactly a catalog key, in each column 0442 rewrites.

```sql
begin transaction read only;
with stored (table_name, column_name, value) as (
  select 'subscriptions', 'plan_tier', plan_tier::text from public.subscriptions
  union all
  select 'organizations', 'billing_plan_tier', billing_plan_tier::text from public.organizations
  union all
  select 'waitlist', 'plan', plan::text from public.waitlist
  union all
  select 'beta_invites', 'plan_tier', plan_tier::text from public.beta_invites
  union all
  select 'mobile_iap_transactions', 'plan_tier', plan_tier::text
    from public.mobile_iap_transactions
),
classified as (
  select table_name, column_name, value,
         case
           when value is null then 'null'
           when value in ('free', 'basic', 'pro', 'max', 'max_15x', 'team', 'team_premium',
                          'enterprise', 'local-only', 'byok') then 'catalog'
           when lower(btrim(value)) in ('hobby', 'pro_plus', 'pro+', 'max-15x', 'max15x',
                                        'max_20x', 'max-20x') then 'rewritten by 0442'
           when lower(btrim(value)) in ('free', 'basic', 'pro', 'max', 'max_15x', 'team',
                                        'team_premium', 'enterprise', 'local-only', 'byok')
             then 'catalog, case or space differs'
           else 'unmapped'
         end as status
    from stored
)
select table_name, column_name, status, value, count(*) as rows
  from classified
 where status <> 'catalog'
 group by table_name, column_name, status, value
 order by table_name, column_name, status, value;
rollback;
```

Reading the result:

- **rewritten by 0442**: expected; 0442 records each in
  `plan_key_migration_0446_backup` and rewrites it.
- **catalog, case or space differs**: the application reads it as that plan;
  0442 leaves it. In `subscriptions.plan_tier` it would fail the re-added
  `subscriptions_plan_tier_check`, so 0442 would abort; fix the row first.
- **unmapped** (including `max_plus` and `max+`, which 0442 deliberately leaves):
  after the deploy the application refuses these accounts with
  `billing_plan_unrecognized` instead of serving them as Free. Any count here
  blocks the deploy until the founder decides each row's plan from its billing
  record.
- **null**: no plan stored; read as Free, as before.

## 6. Migration 0474: `premium` and `ultra` plan keys

Apply `0474_premium_and_ultra_plan_keys.sql` before the code that ships it is
deployed; the deploy workflow's `db:migrate verify` step refuses the deploy
otherwise. The new constraint accepts both spellings, so the running release can still write
old keys, and the new release reads them through `renamed-plan-keys.ts`. The
running release does not know `premium` or `ultra`: from the moment the rows are
rewritten until the new release is live, an account on either plan is told its
plan was not recognised. Apply the migration immediately before the deploy. The rewritten rows are copied to
`plan_key_migration_0474_backup`, which the reversal script restores from. Lookup
keys did not change, so no Stripe resync is needed. Installed clients older than
this release do not recognise `premium` or `ultra` on the wire.

## 7. Launch: wipe the test billing history

Every subscription before launch belongs to the founder's own accounts, so the
founder decided to delete the whole test billing history at launch
(`docs/decisions/2026-11-28-global-usd-catalog.md`). The founder runs these
steps; no agent runs them against production. `scripts/ops/wipe-test-billing.mjs`
does the deletion. It is not a migration, so it never re-runs on a new database
or a replayed branch.

1. **Back up.** Create a Neon branch of production now. It is the only way to
   recover the deleted rows. Note its name.
2. **Dry run, then execute.** With `AGI_DATABASE_URL` set to the production
   direct (non-pooler) connection string of the database owner role:

   ```bash
   node scripts/ops/wipe-test-billing.mjs --database <name>
   node scripts/ops/wipe-test-billing.mjs --execute --database <name> \
     --backup-branch <branch> --target production --confirm-production
   ```

   The dry run prints the rows each table holds and changes nothing. The
   execute refuses unless `--database` is the connected database's name, the
   backup branch is named, and the role bypasses row-level security (otherwise
   it would see only some rows). It runs in one transaction, blocks writes to
   the listed tables until it commits, deletes in foreign-key order, resets each
   workspace's plan columns (`billing_plan_tier`, `stripe_subscription_id`,
   `licensed_premium_seats`, `seat_billing_updated_at`; `stripe_customer_id`
   stays), checks that every listed table is empty, and records the backup branch
   in `security_audit_logs` (`billing.test_history_wiped`). It refuses, changing
   nothing, if a generated image or video still references a usage row, or if
   the database holds a billing-like table the script does not classify. A
   second run is a no-op.

3. **Migrate.** Apply the migrations, 0442 included (`pnpm db:migrate -- apply
--target production --confirm-production`), after the §5 query.
4. **Deploy** the code.
5. **Verify.** The founder's accounts show the Free plan with no credit
   history, `/api/health` reports billing healthy and not `not configured`, and the dry run reports every
   listed table empty.

Deleted: `credit_settlement_jobs`, `credit_idempotency_keys`,
`expiring_credit_purchases`, `credit_transactions`, `bonus_credit_grants`,
`token_credits`, `subscriptions`, `organization_subscription_state_transitions`,
`enterprise_offline_payment_records`, `organization_billing_invoices`,
`organization_billing_contracts`, `organization_commercial_agreements`,
`billing_refund_requests`, `billing_disputes`, `mobile_iap_transactions`,
`mobile_iap_notification_receipts`, `usage_limit_promotion_grants`,
`managed_usage_request_extensions`, `managed_usage_requests`, `usage_events`,
`organization_usage_ledger`, `free_daily_usage_reservations`,
`website_auto_economy_trial_usage`, `free_usage_external_spend`,
`free_usage_budget_alerts`, `free_usage_budget_counters`,
`managed_usage_plan_breaker_holds`, `managed_usage_plan_daily_accounts`,
`managed_usage_plan_daily_spend`, `managed_usage_plan_breaker_alerts`,
`organization_spend_alerts`, `organization_spend_ceiling_alerts`,
`provider_cost_events`, `provider_cost_reconciliation_days`, `cogs_adjustments`.
Kept, with the reason for each in the script: accounts, workspaces,
conversations and content, every audit, consent, erasure and security record,
`processed_stripe_events`, `stripe_cogs_import_coverage`,
`infrastructure_vendor_bills`, store account tokens, spending and auto-reload
settings, the operator Free budget, plan breaker and spend ceiling settings,
promotion and referral records.
