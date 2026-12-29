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
--          given a second time. Every reader joins subscriptions, so a period
--          whose subscription is gone counts for none. The erasure ends the
--          members' open periods first (end_plan_credit_period, 0500).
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
-- Old code: works as before. It never wrote a period for a subscription that
--          does not exist, and it always wrote assignee and date together.
--
-- Order  : before the code. If the code comes first, erasing a payer, a staff
--          member with a case or an administrator fails as it does today, and
--          is tried again after the migration.
--
-- Access : grants and row policies are unchanged.
--
-- Depends: 0004 (token_credits), 0256 (delegations), 0477 (support cases)
-- Reverse: down/0514_erasure_of_payers_and_staff.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.token_credits
  drop constraint if exists token_credits_subscription_id_fkey;

comment on column public.token_credits.subscription_id is
  'The subscription that funded this period; for a seat, the payer''s. Null only for a period without a plan (0488). No foreign key: it keeps its value when the payer is erased.';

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
