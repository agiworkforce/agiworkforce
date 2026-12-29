-- =============================================================================
-- Migration 0514: a payer, a staff member and an administrator can be erased
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- destructive: two constraints are dropped and one of them is replaced by a
--              weaker one. No row and no column is removed.
--
-- Why    : Three links to an account stopped its deletion.
--
--          The usage periods of a Team's members point at the subscription of
--          the person who pays. Deleting that subscription failed as soon as
--          one member had used a seat, so the payer could never be erased.
--
--          A support case loses its assignee when that person's profile goes,
--          but support_tickets_assignment_is_dated wants the date of the
--          assignment gone at the same moment, and nothing removed it.
--
--          A delegation loses the name of who revoked it in the same way, and
--          organization_admin_delegations_revoked_pair wanted both or neither.
--
-- What   : token_credits.subscription_id keeps its value and is no longer a
--          foreign key. A period is a record of what was used and under which
--          subscription; without that value it would read as one without a
--          plan (0488), and bought credits already carried on from it would be
--          given a second time.
--
--          An open period whose subscription is gone would still pay. The
--          balance (get_credit_balance_microusd, 0182) and the admission
--          (reserve_managed_usage_request_with_limits_microusd, 0429) read the
--          open period that ends last and never look at subscriptions. So two
--          triggers keep such a period from existing. Deleting a subscription
--          ends every open period it funds, in the same transaction, and moves
--          the bought and given credits on (end_plan_credit_period, 0500). A
--          new period still has to name a subscription that exists: the check
--          takes the lock the foreign key took, so a period that is opened
--          while the payer is erased is either ended by the deletion or refused.
--
--          A trigger on support_tickets clears the date with the assignee.
--
--          A delegation may be revoked with nobody named. Clearing the date
--          instead would have given the access back.
--
-- Locks  : token_credits, subscriptions, support_tickets and
--          organization_admin_delegations, each for a change of the catalog.
--          Only the check on organization_admin_delegations reads rows, and it
--          holds a handful for each workspace that delegates.
--
-- Old code: works as before, and a payer it erases from then on takes the
--          members' open periods along, because the database ends them. It
--          always wrote assignee and date together.
--
-- Order  : before the code. If the code comes first, erasing a payer, a staff
--          member with a case or an administrator fails as it does today, and
--          is tried again after the migration.
--
-- Access : grants and row policies are unchanged. The two functions on usage
--          periods run as their owner: a member may neither see the payer's
--          subscription nor end a period, and no role may call them directly.
--
-- Depends: 0004 (token_credits), 0256 (delegations), 0477 (support cases),
--          0500 (end_plan_credit_period)
-- Reverse: down/0514_erasure_of_payers_and_staff.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.token_credits
  drop constraint if exists token_credits_subscription_id_fkey;

comment on column public.token_credits.subscription_id is
  'The subscription that funded this period; for a seat, the payer''s. Null only for a period without a plan (0488). No foreign key: it keeps its value when the payer is erased, whose deletion ends the period.';

create or replace function public.require_funding_subscription()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' and new.subscription_id is not distinct from old.subscription_id then
    return null;
  end if;
  perform 1 from public.subscriptions funding
    where funding.id = new.subscription_id
      for key share;
  if not found then
    raise exception using
      errcode = '23503',
      message = 'the subscription that funds this usage period does not exist';
  end if;
  return null;
end;
$$;

revoke all on function public.require_funding_subscription() from public, app_rls;

comment on function public.require_funding_subscription() is
  'A usage period is opened only under a subscription that exists. It waits for a deletion of that subscription that is under way.';

drop trigger if exists token_credits_require_funding_subscription on public.token_credits;
create trigger token_credits_require_funding_subscription
  after insert or update of subscription_id on public.token_credits
  for each row
  when (new.subscription_id is not null)
  execute function public.require_funding_subscription();

create or replace function public.end_periods_of_deleted_subscription()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_holder text;
begin
  for v_holder in
    select distinct seat.user_id
      from public.token_credits seat
     where seat.subscription_id = old.id
       and seat.period_end > now()
     order by seat.user_id
  loop
    perform public.end_plan_credit_period(v_holder, old.id);
  end loop;
  return null;
end;
$$;

revoke all on function public.end_periods_of_deleted_subscription() from public, app_rls;

comment on function public.end_periods_of_deleted_subscription() is
  'The open usage periods a subscription funds, the seats of a Team included, end in the transaction that deletes it.';

drop trigger if exists subscriptions_end_funded_periods on public.subscriptions;
create trigger subscriptions_end_funded_periods
  after delete on public.subscriptions
  for each row execute function public.end_periods_of_deleted_subscription();

create or replace function public.clear_assignment_date_with_assignee()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.assigned_at := null;
  return new;
end;
$$;

comment on function public.clear_assignment_date_with_assignee() is
  'A support case that loses its assignee, when that profile is deleted too, loses the date of the assignment.';

drop trigger if exists support_tickets_unassigned_has_no_date on public.support_tickets;
create trigger support_tickets_unassigned_has_no_date
  before update of assigned_to_user_id on public.support_tickets
  for each row
  when (new.assigned_to_user_id is null and old.assigned_to_user_id is not null)
  execute function public.clear_assignment_date_with_assignee();

alter table public.organization_admin_delegations
  drop constraint if exists organization_admin_delegations_revoked_pair;
alter table public.organization_admin_delegations
  add constraint organization_admin_delegations_revoked_pair
  check (revoked_by_user_id is null or revoked_at is not null);

commit;
