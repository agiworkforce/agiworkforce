# Infrastructure cost allocation

Status: Current
Owner: Founder / billing operator
Last updated: 2026-12-26

The `allocate-infrastructure-costs` cron runs at 06:00 UTC on the 5th of each
month and spreads the previous month's vendor bills across that month's active
accounts in the COGS ledger. The rates it applies live in
`packages/contracts/types/src/rate-card.ts`; the dated survey of vendor unit
prices behind them (2026-09-27) is held privately under D-2026-12-02-18.

This page is the procedure for one step: recording a vendor's bill and checking that it was spread. How
cost is recorded in general, and the monthly finance routine this step belongs to, are in
[cost-accounting.md](../architecture/cost-accounting.md). A vendor invoice and its amount are private:
never write one in this repository, an issue or a pull request.

## What it does

For each vendor in `INFRASTRUCTURE_VENDORS`
(`packages/contracts/types/src/rate-card.ts`):

1. It uses the `infrastructure_vendor_bills` row for the month when one exists.
2. Otherwise, when the vendor has committed monthly rate card rows (Vercel,
   Clerk, Sentry, Resend), it records a `rate_card` bill: the platform fee plus
   any per-active-user charge above the included allowance.
3. Otherwise the vendor is reported as `missing` and nothing is allocated.

It subtracts what that vendor's per-use rows already priced in the month and
writes the remainder as `provider_cost_events` rows with unit basis
`active_user_month`, one per active account, whose totals equal the remainder
to the microUSD and to the cent. In a month with no active account the remainder
is one row with no account, so the cost is never lost.

## Recording an invoice

**Who:** the founder, or the person the founder names for finance. It is a write to the production
database, so follow `docs/runbooks/break-glass-production-access.md`, whose list of allowed reasons does not
name this step yet. After the move to our own machine the way in is `live.sh open-database write`. No console screen does it and the
write leaves no audit row, so note the date and the vendor in the private business archive.

Record each invoice total before 06:00 UTC on the 5th, in microUSD (one US dollar is 1,000,000), against the
first day of the month it covers. `<vendor>` is one of `INFRASTRUCTURE_VENDORS`:

```sql
insert into public.infrastructure_vendor_bills (vendor, billing_month, amount_microusd, source)
values ('<vendor>', '<YYYY-MM-01>', <amount in microUSD>, 'invoice')
on conflict (vendor, billing_month) do update
  set amount_microusd = excluded.amount_microusd,
      source = 'invoice',
      updated_at = now()
  where public.infrastructure_vendor_bills.allocated_at is null;
```

An invoice recorded after its month is allocated is refused by the `where`
clause: the month's rows are already in the ledger. Neon, Cloudflare R2 and
Upstash have no committed monthly fee, so their months are only allocated from
a recorded invoice. A bill recorded for an earlier month that is still
unallocated is picked up by the next run.

**An invoice that arrives after the 5th.** The statement still finishes without an error, so read the row
count it reports: 0 means that the month is already allocated. Do not edit ledger rows. Write the invoice
total and the difference in the private archive, and use the invoice, not the ledger, for that month's
figures. The ledger has no correction path today.

## Checking a run

The cron answers with the month, the active account count, the vendors it
estimated, the vendors missing a bill, and one line per allocated bill. A
missing vendor is also logged as `infrastructure_bill_missing`, and a bill that
could not be allocated as `infrastructure_allocation_failed`; the run then
answers 500 and the next run retries that bill.

To see what was spread, open the Money tab of the operator console (`/admin`) or read the ledger rows whose
`source_ref` starts with `infrastructure_allocation:`.

## Limits

- Only the vendors in `INFRASTRUCTURE_VENDORS` are covered. A cost outside that list (domains, developer
  program fees, our own machine and its power, software for the team) reaches no ledger and is kept in the
  private business archive.
- The list describes the hosting in use today. The decided move to our own machine
  (D-2026-12-25-02, prepared and not done) changes which vendors send a bill; the list has to change with
  it.
- The spread is equal per active account. A heavy and a light account carry the same share.

## Tests

`apps/web/lib/services/__tests__/infrastructure-allocation-service.test.ts` and the route test beside
`apps/web/app/api/cron/allocate-infrastructure-costs/route.ts`.
