-- Reverses 0514. The foreign key comes back unvalidated, because the periods of
-- an erased payer's team name a subscription that is gone. The delegation check
-- does too: a revocation whose author was erased has no name. Both apply to
-- every row written from here on, and erasing a payer fails again.
begin;
set local lock_timeout = '5s';

alter table public.organization_admin_delegations
  drop constraint if exists organization_admin_delegations_revoked_pair;
alter table public.organization_admin_delegations
  add constraint organization_admin_delegations_revoked_pair
  check ((revoked_at is null) = (revoked_by_user_id is null)) not valid;

drop trigger if exists support_tickets_unassigned_has_no_date on public.support_tickets;
drop function if exists public.clear_assignment_date_with_assignee();

drop trigger if exists subscriptions_end_funded_periods on public.subscriptions;
drop function if exists public.end_periods_of_deleted_subscription();
drop trigger if exists token_credits_require_funding_subscription on public.token_credits;
drop function if exists public.require_funding_subscription();

comment on column public.token_credits.subscription_id is null;
alter table public.token_credits
  add constraint token_credits_subscription_id_fkey
  foreign key (subscription_id) references public.subscriptions (id) not valid;

delete from public.schema_migrations
 where filename = '0514_erasure_of_payers_and_staff.sql';

commit;
