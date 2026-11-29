-- =============================================================================
-- Migration 0430: the cost-of-goods summary shows spend nobody was charged for
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : provider spend the company pays without charging the user was not
--          visible as such. A turn whose provider failed after producing
--          output is now recorded as an undelivered cost row, and a turn whose
--          cost above its hold could not be charged records the shortfall as
--          metadata.uncollectedMicrousd on its delivered row. Neither had a
--          line in cogs_summary, so the founder summary showed them only inside
--          total provider cost.
--
-- Shape  : cogs_summary is dropped and recreated from its 0304 body with two
--          trailing columns: absorbed_provider_cost_cents, the provider cost of
--          undelivered rows (failed turns, failed searches, recovered turns
--          that delivered nothing), and uncollected_cents, the summed
--          shortfall. Every existing column and the margin keep their 0304
--          meaning. Callers that select named columns are unaffected.
--
-- Empty  : no rows are rewritten.
--
-- Depends: 0304 (the body replaced), 0127 (provider_cost_events)
-- =============================================================================

begin;

drop function public.cogs_summary(timestamptz, timestamptz);

create function public.cogs_summary(p_start timestamptz, p_end timestamptz)
returns table(
  provider_cost_cents bigint,
  billed_cents bigint,
  stripe_fee_cents bigint,
  refund_cents bigint,
  chargeback_cents bigint,
  chargeback_reserve_cents bigint,
  discount_cents bigint,
  support_adjustment_cents bigint,
  tax_cents bigint,
  gross_margin_cents bigint,
  cache_read_units numeric,
  cache_write_units numeric,
  compaction_saved_units numeric,
  cache_savings_cents bigint,
  cache_write_premium_cents bigint,
  store_commission_cents bigint,
  absorbed_provider_cost_cents bigint,
  uncollected_cents bigint
)
language sql
stable
as $$
  with spend as (
    select coalesce(sum(event.provider_cost_cents), 0)::bigint as provider_cost,
           coalesce(sum(event.billed_cents), 0)::bigint as billed,
           coalesce(sum(event.cache_read_units), 0)::numeric as cache_read,
           coalesce(sum(event.cache_write_units), 0)::numeric as cache_write,
           coalesce(sum(event.compaction_saved_units), 0)::numeric as compaction_saved,
           coalesce(sum(event.cache_savings_cents), 0)::bigint as cache_savings,
           coalesce(sum(event.cache_write_premium_cents), 0)::bigint as cache_write_premium,
           coalesce(sum(event.provider_cost_cents) filter (
             where event.task_outcome = 'undelivered'
           ), 0)::bigint as absorbed,
           coalesce(sum(
             case
               when jsonb_typeof(event.metadata->'uncollectedMicrousd') = 'number'
                 then greatest((event.metadata->>'uncollectedMicrousd')::numeric, 0)
               else 0
             end
           ), 0)::numeric as uncollected_microusd
      from public.provider_cost_events event
     where event.occurred_at >= p_start
       and event.occurred_at < p_end
  ), adjustment as (
    select entry.kind, coalesce(sum(entry.amount_cents), 0)::bigint as amount
      from public.cogs_adjustments entry
     where entry.occurred_at >= p_start
       and entry.occurred_at < p_end
     group by entry.kind
  ), totals as (
    select
      spend.provider_cost,
      spend.billed,
      spend.cache_read,
      spend.cache_write,
      spend.compaction_saved,
      spend.cache_savings,
      spend.cache_write_premium,
      spend.absorbed,
      spend.uncollected_microusd,
      coalesce((select amount from adjustment where kind = 'stripe_fee'), 0) as stripe_fee,
      coalesce((select amount from adjustment where kind = 'refund'), 0) as refund,
      coalesce((select amount from adjustment where kind = 'chargeback'), 0) as chargeback,
      coalesce((select amount from adjustment where kind = 'chargeback_reserve'), 0) as reserve,
      coalesce((select amount from adjustment where kind = 'discount'), 0) as discount,
      coalesce((select amount from adjustment where kind = 'support_adjustment'), 0) as support,
      coalesce((select amount from adjustment where kind = 'tax'), 0) as tax,
      coalesce((select amount from adjustment where kind = 'store_commission'), 0) as store_commission
    from spend
  )
  select
    totals.provider_cost,
    totals.billed,
    totals.stripe_fee,
    totals.refund,
    totals.chargeback,
    totals.reserve,
    totals.discount,
    totals.support,
    totals.tax,
    totals.billed
      - totals.provider_cost
      - totals.stripe_fee
      - totals.refund
      - totals.chargeback
      - totals.reserve
      - totals.discount
      - totals.support
      - totals.store_commission,
    totals.cache_read,
    totals.cache_write,
    totals.compaction_saved,
    totals.cache_savings,
    totals.cache_write_premium,
    totals.store_commission,
    totals.absorbed,
    round(totals.uncollected_microusd / 10000)::bigint
  from totals;
$$;

comment on function public.cogs_summary(timestamptz, timestamptz) is
  'Provider cost, billed amount, payment and support adjustments and gross margin for a period, plus the provider cost of undelivered work (absorbed_provider_cost_cents) and the charge that could not be collected above a hold (uncollected_cents).';

commit;
