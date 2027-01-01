# Cost accounting

Status: Current
Owner: Founder (finance), with the billing engineer
Last updated: 2027-01-01

How the product records what it pays providers and vendors, how shared cost is spread, how revenue
and margin are computed in the operator console, and how the numbers are checked against the
providers' and Stripe's own statements. It also describes the monthly finance routine.

This page is method only. It holds no cost, margin or revenue figure and no vendor bill, because the
repository is public (D-2026-12-02-18). Those figures live in the private business archive.

It does not own:

- prices, checkout, the subscription lifecycle and payment events:
  [billing-and-pricing.md](billing-and-pricing.md);
- what a credit is and how a person's balance moves: [credits.md](credits.md);
- the steps to record one vendor's bill:
  [infrastructure-cost-allocation.md](../runbooks/infrastructure-cost-allocation.md);
- product metrics such as active people and retention: [data-and-analytics.md](data-and-analytics.md).

## State on 2026-12-26

Implemented on main. No run of these jobs in production is recorded. The production database is recorded as paused until
about 2027-01-01, so the daily checks and imports do not run. A provider's report for a day older than `CATCH_UP_DAYS`
(`apps/web/app/api/cron/reconcile-provider-costs/lib/provider-cost-reports.ts`) is not fetched again, so a long pause
leaves a hole. `reconcile-credits` was recorded on 2026-09-10 as answering 500 each day because of test subscriptions the
live Stripe account does not know (`audit/decisions/founder-actions.md`, "[Billing / Stripe] Live-mode cutover"); it was not
read since.

**Everything before launch is test data, except the vendor bills.** On launch day the founder deletes
subscriptions, credits, usage rows, cost rows and adjustments (`scripts/ops/wipe-test-billing.mjs`,
`docs/runbooks/billing-catalog-migration.md`, section 7). The recorded vendor bills in `infrastructure_vendor_bills`
are real and stay; the rows that spread them over accounts are cost rows and go.
Start every series on that day.

## The words

| Word                | Meaning here                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| Provider cost       | What we pay the company that served a model, search, voice, image, video or sandbox                 |
| Customer charge     | What the use took from a person's allowance or credits, at the list price                           |
| Cost record         | One row of `provider_cost_events`                                                                   |
| Adjustment          | One row of `cogs_adjustments`: a payment fee, refund, chargeback, discount, store commission or tax |
| Shared cost         | A monthly bill that belongs to no single request, such as hosting                                   |
| Estimated, reported | What we computed at the time, and what the provider later said                                      |
| Funding class       | Who pays for the use: a paid plan, or one of the ways Free is funded                                |

The code calls provider cost "COGS", cost of goods sold. Money is held in microUSD, one millionth of a
US dollar, because one short call costs less than a cent. Older columns hold whole cents and round
such calls to nothing, so read the microUSD columns for small amounts.

## How cost is recorded

```mermaid
flowchart LR
    A["Request reserves usage"] --> B["Provider call"]
    B --> C["Usage comes back"]
    C --> D["Price from the registry or the rate card"]
    D --> E["Settle: the person's charge"]
    D --> F["provider_cost_events: our cost"]
    G["Monthly vendor bills"] --> H["Spread over active accounts"]
    H --> F
    I["Stripe balance transactions"] --> J["cogs_adjustments"]
    F --> K["Operator console, Money"]
    J --> K
```

**One row for each settled operation.** A paid turn settles through `finalizeManagedUsageRequest`
(`apps/web/lib/services/managed-usage-request-service.ts`), which writes the row through
`recordSettledProviderCost` in `apps/web/lib/services/cogs-ledger-service.ts`. A finished video writes
its own row, because it settles in its own database function. Free writes rows too, with a customer
charge of zero. A turn that gave the person nothing writes a row with no customer charge while the account's
day for uncharged turns has room, and an ordinary charged row after that (`chat-turn-pipeline.md`, "Settlement
and storage"). An answer that came from our cache writes a row with no cost and the cost that was
avoided.

The product improvement engine is on main and switched off. Its analyst's model calls write rows with no
customer charge, under `anonymous` instead of a person, and with a `source_ref` that starts with
`improvement-` (`apps/web/lib/improvement/platform-model-call.ts`). The analyst's daily limit is counted
from them.

Each row says what was bought (`capability`, `provider`, `model`, `route_id`), in which unit and how
many (`unit_basis`, `units`), who used it, on which surface, and whether the work arrived
(`task_outcome`: `delivered`, `undelivered` or `stopped`). `source_ref` is unique, so a settlement that
runs twice is counted once. When an account is erased the row stays without the person: a cost with
no payer is still a cost.

Writing the row never blocks the answer. If it fails, the log carries `cogs_provider_cost_event_lost`.
For a paid turn the daily check below also finds the hole. For Free use, video and search nothing but
that log line shows it.

**Three columns that are easy to confuse:**

| Column                             | What it holds                                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| `customer_canonical_microusd`      | The person's charge. Read this one for value                                                   |
| `provider_estimated_cost_microusd` | Our cost, worked out at the moment of settling, with purchase fees and sales tax we pay on top |
| `provider_reported_cost_microusd`  | What the provider itself said for this call, when it says it. Never includes those fees        |

`billed_cents` looks like the customer's charge and is not. For paid use it has held the provider cost
since the first version of the table; migration 0180 kept it and wrote the warning on the column. Never
compute a margin from it.

## Where a price comes from

- **Tokens:** `LLMCostCalculator` in `apps/web/lib/services/llm-cost-calculator.ts` reads the model
  registry, for the route that served the call. The registry can hold a dated price
  (`effectiveFrom`, `effectiveUntil`), so a price change that a provider announced takes effect on its day.
  A model with no price is refused with `UnpricedModelError`; it is never treated as free. In an
  emergency the setting `AGI_PRICING_UNPRICED_POLICY=warn` lets it run at a fallback price and logs each use.
- **Everything else:** `FEATURE_RATE_CARD` in `packages/contracts/types/src/rate-card.ts`. Each entry
  carries its source, the date it was read and whether it is an estimate. A deployment can override an
  entry with an environment variable (`resolveFeatureRate`).
- **Fees on buying from a provider:** `getProviderPurchaseRates` in the model registry adds the fee on
  prepaid balance and sales tax to our cost. The customer's charge never includes them.

**What is kept of a price.** The cost is computed once and stored in the row with the units. A later
price change does not alter old rows. The unit price itself is not stored: to explain an old row, read
the registry as it was on that date in Git. Prices are updated through the model catalog process in
[model-registry.md](model-registry.md), never by editing a consumer.

## Shared cost

Hosting, sign-in, email, monitoring, cache and storage are paid by the month. On the fifth of each month the job
`allocate-infrastructure-costs` spreads the previous month's bills
(`apps/web/lib/services/infrastructure-allocation-service.ts`):

1. For each vendor in `INFRASTRUCTURE_VENDORS` it takes the recorded invoice, or a rate card estimate
   where the vendor has a fixed monthly fee. A vendor with neither is reported as missing.
2. It subtracts what single calls already recorded for that vendor.
3. It divides the rest equally over the accounts that used the product that month.

`allocated per account = (vendor bill − cost already recorded per use) ÷ active accounts`

Active here is the job's own count (`ACTIVE_ACCOUNTS_CTE`): accounts with a cost row in the month that is not
a shared-cost row, or with a Free usage reservation. Staff and test accounts are in it. It is not the count of
[success-metrics.md](../product/success-metrics.md).

Cost outside that list reaches no ledger: software for the team, developer programs, domains, our own
machines and power, people. It belongs to the private figures, and the console's margin is therefore a
contribution, not a profit.

## Revenue, as the code computes it

The console does not read revenue from invoices. `readEconomicsSummary` in
`apps/web/features/admin/services/economics-summary.ts` derives it and says so in its answer
(`derived_from_plan_price`):

- **Subscriptions:** for every active or trialing subscription row in the window,
  `monthly catalog price × (days in the window ÷ 30)`.
- **Credit purchases:** the amount charged, in full, on the day of the purchase. Only US dollar
  purchases count.
- **Store commission:** the highest commission of the store, on those amounts.

This is an operating estimate. It is not revenue recognition in the accounting sense, where a
prepaid term is earned over its days and an unspent credit is still owed to the customer. The code
computes neither. The statutory books are made from Stripe's and the stores' own reports, and how to
treat prepaid terms and unspent credits is the accountant's decision.

## Margin and unit economics

Three calculations exist and answer different questions. Do not compare one with another.

| Name in the code                                 | Formula                                                                                                                                                            | Shown at                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Contribution (`contributionMicrousd`)            | derived revenue − provider and shared cost − Stripe fees − store commission. Contribution margin = contribution ÷ derived revenue                                  | Money, and Today                      |
| Gross margin of the ledger (`cogs_summary`)      | `billed_cents` − provider cost − Stripe fees − refunds − chargebacks − reserve − discounts − support adjustments − store commission. Tax is listed, not subtracted | Money, costs panel, as "Usage margin" |
| Gross margin in product metrics (`gross_margin`) | (derived revenue − cost) ÷ derived revenue, with no payment fees                                                                                                   | Product metrics                       |

The second one starts from `billed_cents`, which is our own cost for paid use. It shows leakage in the
usage ledger. It is not the business's margin. Its cost is exact, but `billed_cents` is still rounded for each row, so many
small paid calls make it too low (BILLING-LEDGER-MARGIN-BILLED-CENTS-01). This is one reason Today and Money can disagree
(STAFF-CONSOLE-MONEY-MISMATCH-01 in `audit/registers/known-flaws.md`).

Unit figures:

| Figure                                       | Formula                                                                                                                                                 | Code                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Cost per active account                      | cost of rows with an account ÷ accounts with at least one row                                                                                           | `summarizeCogsAccountAttribution`                     |
| Cost per finished task                       | cost of the first delivered row of each task ÷ delivered tasks. Later rows of the same task are shown as repeat cost                                    | `summarizeTaskEconomics`                              |
| Cost nobody received                         | cost of `undelivered` rows                                                                                                                              | `summarizeCogs`                                       |
| Use we could not charge                      | sum of `uncollectedMicrousd`                                                                                                                            | `uncollected_cents` in `cogs_summary`                 |
| Cost by who funds it                         | cost grouped by funding class                                                                                                                           | `summarizeCogsByFundingClass`                         |
| Revenue per active account (`arpu_microusd`) | derived revenue of the period ÷ accounts active in the 30 days before the period ends, Free included. How to read it: `docs/product/success-metrics.md` | `apps/web/features/admin/services/product-metrics.ts` |
| Yearly run rate (`arr_microusd`)             | catalog price × paid subscribers × 12. An estimate from list prices                                                                                     | the same file                                         |

The first three figures, the provider cost of `summarizeCogs` and a workspace's cost add microUSD and round the total once
(`costMicrousdSql` in `apps/web/lib/services/provider-purchase-costs.ts`). Never sum `provider_cost_cents`: it is rounded for
each row, so a call under half a cent counts as zero there. The SQL functions `cogs_summary`, `task_economics` and
`organization_spend_overview` still do; read them through `cogs-ledger-service.ts`, which corrects their costs.
They are in the costs panel, which only the platform admin sees; Finance and Analyst have no page with it (`ROLE_PANELS` in
`apps/web/features/admin/lib/staff-role-panels.ts`).

Stripe defines revenue per user over paying subscribers only, so our `arpu_microusd` cannot be compared with
another company's. Before a plan goes on sale a different check applies: `channelSellability`, described in
[billing-and-pricing.md](billing-and-pricing.md), section 3.

Staff, test accounts and platform admins are left out of contribution and of the product metrics
(`apps/web/features/admin/services/stats-population.ts`); rows with no account are kept. `cogs_summary` and
the unit figures built on the ledger count everybody.

## Checking the numbers

| Check                           | When                              | What it compares                                                                                                                                                                                                        | Where the result is                                                                              |
| ------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Usage against cost              | daily, `reconcile-provider-costs` | Each settled turn against its cost row. Findings: `cost_without_usage`, `usage_without_cost`, `negative_margin`                                                                                                         | Log event `managed_usage_reconciliation_findings`                                                |
| Ledger against provider reports | the same job                      | The previous day's cost as the provider's admin report states it, for the providers that offer one and whose admin key is set. Earlier missing days are fetched again for six days                                      | `provider_cost_reconciliation_days`, and the gap list in Money                                   |
| Stripe money                    | daily, `reconcile-credits`        | Imports fees, refunds, chargebacks and reserves from Stripe's balance transactions, and discounts from its invoices. `stripe_cogs_import_coverage` records how far the import is complete; a failed range is read again | `cogs_adjustments`; failure `cogs_import_coverage_behind`                                        |
| Stripe subscriptions            | the same job                      | Our stored status and period against Stripe, repaired from Stripe. Paid plans in Stripe that no account here holds, applied when safe                                                                                   | Mail when more than a set share of a large sample differs; report on plans it could not apply    |
| Charged price against plan      | daily, `reconcile-billed-plans`   | The price Stripe charges against the plan we give. Repairs nothing                                                                                                                                                      | Mail on the same condition; with fewer subscriptions, only the log line `billed_plan_divergence` |

A provider without a report endpoint is logged as `provider_cost_report_unknown`, and one without a key
as `provider_cost_report_not_configured`. Its cost stays an estimate until a person compares the
invoice. `reconcile-credits` also states its own window rules in
`apps/web/lib/services/cogs-import-coverage.ts`; an operator reimports older days by moving
`covered_until` back.

## Who may see it

`economics.read` (platform admin, finance, analyst) opens revenue and margin. `economics.provider_cost`
also lets engineering see cost, with the revenue columns removed on the server. The roles are in
[administration.md](administration.md). Reading leaves no audit row.

## The monthly finance routine

**Who:** the founder. The finance staff role opens the console's figures (`/admin/staff/finance`), but no step
below can be done from that page alone: they need the production database, the logs, Stripe or the bank, which no staff role
gives. A coding
agent may prepare the method and the queries; it never writes a figure into this repository.

**When:** before 06:00 UTC on the fifth for step 1, because the shared cost job runs then. The rest within the
first ten days of the month.

| Step                                                                                                                                                                                                                                                                              | Input                                          | Output                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| 1. Collect last month's vendor invoices and record each total ([infrastructure-cost-allocation.md](../runbooks/infrastructure-cost-allocation.md))                                                                                                                                | Vendor invoices                                | Rows in `infrastructure_vendor_bills`                  |
| 2. On the day the job runs, read its answer: every vendor allocated, none missing. The host keeps logs for one day                                                                                                                                                                | The job's answer or its log                    | A vendor to chase, or nothing                          |
| 3. Compare each provider's monthly invoice with the ledger's total for that provider, over all accounts. Use the query below, not the Money table: that table leaves out staff and test accounts, and an invoice does not                                                         | Provider invoices, the query                   | The gap per provider, and its cause if it is not small |
| 4. Compare Stripe's balance report with the adjustments and the payouts with the bank. Check that the import coverage reached the end of the month                                                                                                                                | Stripe reports, store reports once stores sell | The gap per kind                                       |
| 5. Find what the ledger could not explain. Logs last one day, so a month cannot be searched. Costs without a provider: rows with `provider = 'unknown'`. Findings of the daily check: run the comparison again for the month. Tax: Stripe's own tax reports, by country and state | The cost table, Stripe's tax reports           | Sales for the accountant; defects for engineering      |
| 6. Compute the month's revenue from Stripe's and the stores' reports, never from the console's estimate, and set cost against it                                                                                                                                                  | The outputs above                              | The month's figures, in the private business archive   |
| 7. Compare what payments really cost with `PAYMENT_COST_POLICY`. A gap that stays for months changes the policy's version                                                                                                                                                         | Step 4                                         | A decision, and a code change without the figures      |

The query for step 3. A provider's own figure never holds the fee and the tax we assume, so they are
added to it here; the estimate already holds them, and an invoice shows them:

```sql
select provider,
       sum(coalesce(
         provider_reported_cost_microusd
           + coalesce((metadata->>'purchaseFeeMicrousd')::bigint, 0)
           + coalesce((metadata->>'purchaseTaxMicrousd')::bigint, 0),
         provider_estimated_cost_microusd,
         provider_cost_cents::bigint * 10000
       )) as microusd
  from provider_cost_events
 where occurred_at >= '<first day of the month>' and occurred_at < '<first day of the next month>'
   and unit_basis <> 'active_user_month'
 group by provider;
```

Today no paid plan is sold, so steps 4, 6 and 7 have nothing to compare yet. They start with the first sale.

## Known gaps

- The derived revenue ignores refunds, chargebacks, discounts and tax. It counts one price for each
  subscription row, so extra Team seats are missing, and it counts an Enterprise contract as unpriced
  and a yearly plan at the monthly price (ADMIN-REVENUE-ESTIMATE-GAPS-01).
- Money Stripe gives back after a dispute is won, or after a refund fails, is not recorded:
  `importStripeCogsAdjustments` keeps only the amounts that leave the balance. Chargebacks are then too
  high until a person corrects for it.
- Nothing ever sets a row to `reconciled`. The status exists; the comparison is per provider and day, not
  per row.
- A cost row that could not be written (`cogs_provider_cost_event_lost`) leaves only a log line, and logs last one day. For
  Free use, video and search it cannot be found afterwards.
- The ledger's gross margin takes `billed_cents`, which is rounded for each row: BILLING-LEDGER-MARGIN-BILLED-CENTS-01.
- A guest's turn that ends before the provider counts it writes no cost row: WEB-GUEST-UNCOUNTED-TURN-COST-01.
- What the improvement engine's runner spends on models is kept in `improvement_tasks` and writes no cost
  row. If its key belongs to our provider account, step 3 of the routine shows it as a gap.
- Granted credits write no adjustment. Their cost shows when they are used, without the reason.
- Free search and sandbox rows carry no funding class: WEB-FREE-TOOL-COGS-UNCLASSIFIED-01.
- Some data tools record no cost at all: WEB-DATA-TOOLS-UNMETERED-01.
- Live voice records slightly too little for the model behind a call, and nothing for a reply that ends long after the call:
  WEB-VOICE-BACKEND-CACHE-WRITE-UNPRICED-01 and WEB-VOICE-LATE-BACKEND-REPLY-UNCOUNTED-01.
- What a Free route records as its provider was never checked:
  WEB-FREE-PROVIDER-ATTRIBUTION-UNVERIFIED-01.
- The method was read in the code. No month has been closed with it.

## How it is tested

Unit tests beside the code: `apps/web/lib/services/cogs-ledger-service.test.ts`,
`cogs-reconciliation.test.ts`, `cogs-task-economics.test.ts`, `cogs-token-classes.test.ts` and
`stripe-settlement-reconciliation-service.test.ts` in the same folder;
`apps/web/features/admin/services/economics-summary.test.ts` and `stats-population.test.ts` beside it.
Guards: `pnpm check:ledger-postings`, `pnpm check:money-paths`, `pnpm check:provider-call-reservation`.
For a person: `docs/qa/admin/console-costs-and-operations.md`.

When you add a paid capability, add its unit and its rate card entry, settle it through
`recordSettledProviderCost`, and give the row a stable `source_ref`. A capability without these is
spend nobody can see.

## External references

Read 2026-12-26. They describe Stripe's reports and terms, not our product.

- Balance summary report: <https://docs.stripe.com/reports/balance>
- Matching payouts with the bank: <https://docs.stripe.com/reports/payout-reconciliation>
- How Stripe defines recurring revenue, revenue per user and churn:
  <https://docs.stripe.com/billing/subscriptions/analytics>
- What accounting revenue recognition involves: <https://docs.stripe.com/revenue-recognition>
