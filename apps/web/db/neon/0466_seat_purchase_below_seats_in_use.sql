-- =============================================================================
-- Migration 0466: a Team seat purchase can lower the licence below the seats in
-- use, and a new seat past the licence is still refused
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : organizations_seats_within_license (0085) held seats_consumed at or
--          below licensed_seats on every write to the row. When an owner buys
--          fewer seats than the organization already uses, the Stripe webhook
--          writes the smaller licensed_seats, the CHECK fails and the whole
--          webhook transaction rolls back, so the subscription, the plan and
--          the seat count all stay stale (follow-up to security finding S-F49).
--
-- Shape  : the CHECK is dropped. The same refusal moves into the two triggers
--          that add a seat: a membership INSERT (sync_organization_membership_state)
--          and an invitation that becomes pending (sync_organization_invitation_seats,
--          on INSERT or on UPDATE back to pending). Each raises check_violation
--          naming the constraint organizations_seats_within_license, the name the
--          application already maps to its 409 (isSeatCeilingError,
--          withSeatAccountingErrors). A seat that is released (a member removed,
--          an invitation revoked, declined, expired or accepted) and every other
--          membership UPDATE are never refused, so an organization over its
--          licence can always shrink back under it.
--
-- Order  : each trigger runs its existing UPDATE first, which takes the
--          organization row lock, and then compares the counter it just wrote
--          with licensed_seats. Two administrators taking the last seat still
--          serialize on that lock and the second is refused, as the CHECK did.
--          Accepting an invitation still releases the invitation's seat before
--          the membership row takes one, so it is refused only while the
--          organization is over its licence.
--
-- Access : unchanged. Both functions keep security definer, search_path
--          public, pg_temp, their owner and their grants: create or replace
--          keeps the owner and the ACL, and the revoke from public that 0085
--          issued is repeated. The bodies are 0085's, verbatim, with only the
--          refusal block added. No policy, table grant or column changes.
--
-- destructive: the seat ceiling CHECK organizations_seats_within_license is dropped on purpose; the membership and invitation triggers enforce the same ceiling for new seats only.
--
-- Depends: 0085_organization_seats_lifecycle
-- =============================================================================

begin;

alter table public.organizations
  drop constraint if exists organizations_seats_within_license;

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

  if tg_op = 'INSERT' and exists (
    select 1
      from public.organizations as o
     where o.id = target_org
       and o.seats_consumed > o.licensed_seats
  ) then
    raise exception 'new member exceeds the licensed seats of organization % (organizations_seats_within_license)', target_org
      using errcode = 'check_violation',
            constraint = 'organizations_seats_within_license',
            schema = 'public',
            table = 'organizations';
  end if;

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

  if seat_delta > 0 and exists (
    select 1
      from public.organizations as o
     where o.id = target_org
       and o.seats_consumed > o.licensed_seats
  ) then
    raise exception 'pending invitation exceeds the licensed seats of organization % (organizations_seats_within_license)', target_org
      using errcode = 'check_violation',
            constraint = 'organizations_seats_within_license',
            schema = 'public',
            table = 'organizations';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.sync_organization_membership_state() from public;
revoke all on function public.sync_organization_invitation_seats() from public;

comment on function public.sync_organization_membership_state() is
  'Keeps organizations.seats_consumed and owner_user_id in step with organization_members. A new member that takes the organization past licensed_seats is refused with constraint organizations_seats_within_license; removals and updates are never refused, so an organization whose licence was lowered below its seats in use can shrink back under it.';
comment on function public.sync_organization_invitation_seats() is
  'A pending invitation holds a seat in organizations.seats_consumed. An invitation that becomes pending past licensed_seats is refused with constraint organizations_seats_within_license; releasing a seat is never refused.';

commit;
