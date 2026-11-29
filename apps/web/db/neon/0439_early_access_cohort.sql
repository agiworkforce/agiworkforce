-- =============================================================================
-- Migration 0440: the early-access cohort and the Free usage controls row
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : The owner keeps today's generous Free allowance for an authorized
--          early-access cohort and never for an unlimited number of new
--          accounts (owner decisions 2026-11-28, second message, item 7). The
--          allowance had no eligibility rule at all: every account without a
--          paid subscription drew it.
--
-- What   : free_usage_controls is one row, the run-time owner of every
--          operator value: the cohort switch, its size cap, its end date, the
--          per-account term, the "accounts that existed before" rule, the mode
--          for accounts outside the cohort, the provisional Free windows, and
--          the provider and feature kill switches. Admission reads it inside
--          the reservation transaction, so a change applies to the next
--          request without a deploy and without a cache.
--
--          early_access_cohort_members holds who is in, from which source, and
--          until when. early_access_codes are the cohort's own invite codes.
--          They are deliberately not beta_invites: a beta_redemptions row
--          opens paid checkout (lib/server/billing-waitlist-access.ts).
--
--          The cap is enforced under the controls row lock, so concurrent
--          redemptions cannot overfill it. Accounts that existed before
--          existing_accounts_before are grandfathered: they are enrolled on
--          their first Free request without consulting the cap, because the
--          owner required existing accounts to keep today's allowance.
--
-- Seed   : placeholder values the owner must confirm (economics phase 3,
--          item 5): at most 20 accounts, a 60-day term, the cohort ending
--          2027-01-01, and every account that exists when this applies
--          grandfathered. outside_cohort_mode is null, which means the
--          deploy-time default in lib/early-access/free-usage-program.ts.
--
-- Access : nothing is granted to app_rls on the tables. The application reads
--          and writes them only through the security definer functions here
--          and in 0441, each of which refuses a user id other than the
--          request's own claim.
--
-- Reverse: down/0440_early_access_cohort.down.sql
-- =============================================================================

begin;

create table public.free_usage_controls (
  id boolean primary key default true check (id),
  cohort_enabled boolean not null default true,
  cohort_max_accounts integer not null default 20 check (cohort_max_accounts >= 0),
  cohort_ends_at timestamptz not null,
  member_term_days integer not null default 60 check (member_term_days between 1 and 3650),
  existing_accounts_before timestamptz,
  outside_cohort_mode text
    check (outside_cohort_mode is null
      or outside_cohort_mode = any (array['waitlist_only', 'provisional_free'])),
  provisional_five_hour_microusd bigint check (provisional_five_hour_microusd >= 0),
  provisional_weekly_microusd bigint check (provisional_weekly_microusd >= 0),
  provisional_monthly_microusd bigint check (provisional_monthly_microusd >= 0),
  provisional_ip_daily_microusd bigint check (provisional_ip_daily_microusd >= 0),
  disabled_providers text[] not null default '{}',
  disabled_features text[] not null default '{}',
  alert_thresholds_pct integer[] not null default '{50,80,100}',
  updated_at timestamptz not null default now(),
  constraint free_usage_controls_disabled_features_known
    check (disabled_features <@ array['chat', 'background', 'search', 'image', 'voice', 'sandbox', 'places']),
  constraint free_usage_controls_disabled_providers_shape
    check (array_to_string(disabled_providers, ',') ~ '^([a-z0-9][a-z0-9_.-]{0,63}(,|$))*$'),
  constraint free_usage_controls_alert_thresholds_valid
    check (alert_thresholds_pct <@ array[1, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 100])
);

comment on table public.free_usage_controls is
  'One row: the run-time operator values for Free managed usage (cohort, outside-cohort mode, provisional windows, kill switches). Read inside the reservation transaction; no cache.';

insert into public.free_usage_controls (cohort_ends_at, existing_accounts_before)
values ('2027-01-01T00:00:00Z', now());

alter table public.free_usage_controls enable row level security;
alter table public.free_usage_controls force row level security;

create table public.early_access_codes (
  id uuid primary key default gen_random_uuid(),
  code_sha256 text not null unique check (code_sha256 ~ '^[a-f0-9]{64}$'),
  label text check (label is null or char_length(label) <= 200),
  max_redemptions integer not null check (max_redemptions >= 1),
  redemptions integer not null default 0 check (redemptions >= 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint early_access_codes_redemptions_within_max check (redemptions <= max_redemptions)
);

comment on table public.early_access_codes is
  'Invite codes that enroll an account in the early-access cohort. Stored as the sha256 of the lower-cased code. Unrelated to beta_invites, which open paid checkout.';

alter table public.early_access_codes enable row level security;
alter table public.early_access_codes force row level security;

create table public.early_access_cohort_members (
  user_id text primary key references public.profiles(id) on delete cascade,
  source text not null
    check (source = any (array['existing_account', 'allow_list', 'access_code'])),
  code_id uuid references public.early_access_codes(id) on delete set null,
  enrolled_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  constraint early_access_cohort_members_expires_after_enrolment check (expires_at > enrolled_at)
);

comment on table public.early_access_cohort_members is
  'Accounts admitted to the early-access testing allowance, with the source that admitted them and the per-account end date.';

alter table public.early_access_cohort_members enable row level security;
alter table public.early_access_cohort_members force row level security;

revoke all on public.free_usage_controls from app_rls;
revoke all on public.early_access_codes from app_rls;
revoke all on public.early_access_cohort_members from app_rls;

-- Enrolls one account. Locks the controls row first, so every enrolment is
-- serialized and the cap counts members that are committed. Grandfathered
-- existing accounts pass p_override_cap; nothing else does.
create function public.early_access_enroll(
  p_user_id text,
  p_source text,
  p_code_id uuid,
  p_override_cap boolean
)
returns table(enrolled boolean, error text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_controls public.free_usage_controls%rowtype;
  v_member public.early_access_cohort_members%rowtype;
  v_active integer;
  v_expires timestamptz;
begin
  select * into v_controls from public.free_usage_controls where id for update;
  if not found then
    return query select false, 'controls_unavailable'::text, null::timestamptz;
    return;
  end if;

  select * into v_member from public.early_access_cohort_members m where m.user_id = p_user_id;
  if found then
    if v_member.revoked_at is null and v_member.expires_at > now() then
      return query select true, 'already_member'::text, v_member.expires_at;
    else
      return query select false, 'already_used'::text, v_member.expires_at;
    end if;
    return;
  end if;

  if not v_controls.cohort_enabled then
    return query select false, 'cohort_paused'::text, null::timestamptz;
    return;
  end if;
  if now() >= v_controls.cohort_ends_at then
    return query select false, 'cohort_ended'::text, v_controls.cohort_ends_at;
    return;
  end if;

  if not p_override_cap then
    select count(*) into v_active
      from public.early_access_cohort_members m
     where m.revoked_at is null and m.expires_at > now();
    if v_active >= v_controls.cohort_max_accounts then
      return query select false, 'cohort_full'::text, null::timestamptz;
      return;
    end if;
  end if;

  v_expires := least(
    now() + make_interval(days => v_controls.member_term_days),
    v_controls.cohort_ends_at
  );
  insert into public.early_access_cohort_members (user_id, source, code_id, expires_at)
  values (p_user_id, p_source, p_code_id, v_expires);
  return query select true, null::text, v_expires;
end;
$$;

revoke all on function public.early_access_enroll(text, text, uuid, boolean) from public;

comment on function public.early_access_enroll(text, text, uuid, boolean) is
  'Operator and internal enrolment into the early-access cohort, under the controls row lock. Not granted to app_rls: the allow-list is the operator calling this with source allow_list.';

-- Redeems a cohort invite code for the calling account.
create function public.early_access_redeem_code(p_user_id text, p_code text)
returns table(enrolled boolean, error text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code public.early_access_codes%rowtype;
  v_result record;
begin
  if p_user_id is null or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'early access redemption for another account';
  end if;

  -- Controls first, then the code: the same order early_access_enroll takes.
  perform 1 from public.free_usage_controls where id for update;

  select * into v_code
    from public.early_access_codes c
   where c.code_sha256 = encode(sha256(convert_to(lower(btrim(p_code)), 'UTF8')), 'hex')
     and c.active
   for update;
  if not found then
    return query select false, 'invalid_code'::text, null::timestamptz;
    return;
  end if;
  if v_code.expires_at is not null and v_code.expires_at <= now() then
    return query select false, 'expired'::text, v_code.expires_at;
    return;
  end if;
  if v_code.redemptions >= v_code.max_redemptions then
    return query select false, 'fully_redeemed'::text, null::timestamptz;
    return;
  end if;

  select * into v_result from public.early_access_enroll(p_user_id, 'access_code', v_code.id, false);
  if v_result.enrolled and v_result.error is null then
    update public.early_access_codes set redemptions = redemptions + 1 where id = v_code.id;
  end if;
  return query select v_result.enrolled, v_result.error, v_result.expires_at;
end;
$$;

revoke all on function public.early_access_redeem_code(text, text) from public;
grant execute on function public.early_access_redeem_code(text, text) to app_rls;

comment on function public.early_access_redeem_code(text, text) is
  'Enrolls the calling account (request claim must equal p_user_id) through a cohort invite code, within the cohort cap.';

commit;
