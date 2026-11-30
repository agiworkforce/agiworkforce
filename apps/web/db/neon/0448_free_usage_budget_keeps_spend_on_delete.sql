-- =============================================================================
-- Migration 0448: deleting a settled Free reservation keeps its spend counted
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : free_usage_reservation_counters (0440) subtracted a row's whole
--          contribution on DELETE. Erasing an account cascades from profiles
--          into free_daily_usage_reservations, so every settled row of the
--          erased account handed its spend back to the global Free budget
--          lines: the budget read lower than what AGI had paid, and the Free
--          program could admit that much again (WEB-FREE-BUDGET-REFUNDED-ON-
--          ERASURE-01). free_usage_external_spend, insert-only, kept its spend.
--
-- Shape  : the trigger function is replaced. An UPDATE still moves the row's
--          old contribution out and its new one in. A DELETE subtracts only an
--          open hold (settled_at is null), which the deleted row no longer
--          reserves; a settled row's spend is money already paid and stays in
--          the counters, whichever process deletes the row (erasure, a
--          retention sweep).
--
-- Empty  : counters already reduced by an earlier erasure are not restored;
--          the deleted rows are gone and their spend cannot be recomputed.
--
-- Depends: 0440 (free_usage_reservation_counters, free_usage_apply_reservation)
-- =============================================================================

begin;

create or replace function public.free_usage_reservation_counters()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.funding_class = any (array['early_access', 'public_free']) then
    perform public.free_usage_lock_counters(old.funding_class, old.created_at);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.funding_class = any (array['early_access', 'public_free']) then
    perform public.free_usage_lock_counters(new.funding_class, new.created_at);
  end if;
  -- A deleted settled row's spend was paid; only a deleted open hold returns.
  if tg_op = 'UPDATE' or (tg_op = 'DELETE' and old.settled_at is null) then
    perform public.free_usage_apply_reservation(old, -1);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.free_usage_apply_reservation(new, 1);
  end if;
  return null;
end;
$$;

revoke all on function public.free_usage_reservation_counters() from public;

comment on function public.free_usage_reservation_counters() is
  'Keeps the Free budget counters equal to open holds plus settled spend. A deleted row releases only an open hold; settled spend stays counted when the row is erased or swept.';

commit;
