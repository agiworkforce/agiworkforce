-- Reversal of 0466: the seat ceiling is a CHECK on organizations again, and the
-- membership and invitation triggers go back to their 0085 bodies.
--
-- WHAT THIS COSTS: a Team seat purchase below the seats in use rolls the whole
-- Stripe webhook back again, so the subscription, plan and seat count stay
-- stale until the purchase covers every seat in use (S-F49 follow-up).
--
-- IT REFUSES while any organization is over its licence. The CHECK is added
-- validated, so if seats_consumed exceeds licensed_seats anywhere the whole
-- reversal aborts and 0466 stays in place. Bring those organizations back
-- under their licence first (remove members or revoke pending invitations, or
-- raise the purchase); adding the CHECK unvalidated instead would leave rows on
-- which every later write, removing a member included, fails.
--
-- ROLLBACK ORDER: roll back the build that writes a licence below the seats in
-- use before running this, or its webhooks fail against the CHECK.

begin;

create or replace function public.sync_organization_membership_state()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_org uuid;
  seat_delta integer := 0;
begin
  if tg_op = 'INSERT' then
    target_org := new.organization_id;
    seat_delta := 1;
  elsif tg_op = 'DELETE' then
    target_org := old.organization_id;
    seat_delta := -1;
  else
    target_org := new.organization_id;
    seat_delta := 0;
  end if;

  update public.organizations as o
     set seats_consumed = o.seats_consumed + seat_delta,
         owner_user_id = (
           select m.user_id
             from public.organization_members as m
            where m.organization_id = target_org
              and m.role = 'owner'
            limit 1
         )
   where o.id = target_org;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.sync_organization_invitation_seats()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_org uuid;
  seat_delta integer := 0;
begin
  if tg_op = 'INSERT' then
    target_org := new.organization_id;
    seat_delta := case when new.status = 'pending' then 1 else 0 end;
  elsif tg_op = 'DELETE' then
    target_org := old.organization_id;
    seat_delta := case when old.status = 'pending' then -1 else 0 end;
  else
    target_org := new.organization_id;
    if old.status = 'pending' and new.status <> 'pending' then
      seat_delta := -1;
    elsif old.status <> 'pending' and new.status = 'pending' then
      seat_delta := 1;
    end if;
  end if;

  if seat_delta <> 0 then
    update public.organizations as o
       set seats_consumed = o.seats_consumed + seat_delta
     where o.id = target_org;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_organization_membership_state() from public;
revoke all on function public.sync_organization_invitation_seats() from public;

comment on function public.sync_organization_membership_state() is null;
comment on function public.sync_organization_invitation_seats() is null;

alter table public.organizations
  add constraint organizations_seats_within_license check (seats_consumed <= licensed_seats);

delete from public.schema_migrations where filename = '0466_seat_purchase_below_seats_in_use.sql';

commit;
