-- Reversal of 0448: deleting a settled Free reservation again subtracts its spend.
--
-- WHAT THIS COSTS: erasing an account or sweeping settled rows hands their
-- spend back to the Free budget lines again. Counters are not rewritten.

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
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.free_usage_apply_reservation(old, -1);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.free_usage_apply_reservation(new, 1);
  end if;
  return null;
end;
$$;

comment on function public.free_usage_reservation_counters() is null;

delete from public.schema_migrations where filename = '0448_free_usage_budget_keeps_spend_on_delete.sql';

commit;
