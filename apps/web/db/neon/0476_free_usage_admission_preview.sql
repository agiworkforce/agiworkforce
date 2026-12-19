-- =============================================================================
-- Migration 0476: a read-only preview of Free usage admission
--
-- Why    : a Free account refused by a Free program stop (the shared daily
--          budget, an early-access budget, a paused feature) still read
--          `has_usage_remaining: true` from the usage summary, because the stop
--          is decided only inside free_usage_admit, which locks counters and
--          can enrol and so cannot run on a read. The side panel left the
--          composer open and every send failed until the stop lifted
--          (Chrome readiness, 2026-12-13).
--
-- Shape  : free_usage_admission_preview(user, provider, feature, outside_default)
--          answers what free_usage_admit (0462) would decide for a metered
--          turn: 'admit' or 'refuse', the refusal reason and when it lifts. It
--          is STABLE and only reads: no counter lock, no enrolment, no write. A
--          pre-cohort account that admission would grandfather into an open
--          cohort is previewed as that cohort's member. Promotion and
--          free-pool routes are not previewed: they are admitted per turn.
--          free_usage_admit is not changed.
--
-- Depends: 0440 (free_usage_controls, early_access_cohort_members),
--          0462 (free_usage_class_room, free_usage_admit)
-- =============================================================================

begin;

create or replace function public.free_usage_admission_preview(
  p_user_id text,
  p_provider text,
  p_feature text,
  p_outside_default text
)
returns table(decision text, reason text, reset_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_controls public.free_usage_controls%rowtype;
  v_member public.early_access_cohort_members%rowtype;
  v_has_member boolean := false;
  v_would_enrol boolean := false;
  v_profile_created timestamptz;
  v_exit_reason text;
  v_exit_at timestamptz;
  v_room record;
  v_mode text;
begin
  if p_user_id is null or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'free usage preview for another account';
  end if;

  select * into v_controls from public.free_usage_controls where id;
  if not found then
    return query select 'refuse'::text, 'controls_unavailable'::text, null::timestamptz;
    return;
  end if;

  if p_provider = any (v_controls.disabled_providers) then
    return query select 'refuse'::text, 'provider_paused'::text, null::timestamptz;
    return;
  end if;
  if p_feature = any (v_controls.disabled_features) then
    return query select 'refuse'::text, 'feature_paused'::text, null::timestamptz;
    return;
  end if;

  select * into v_member from public.early_access_cohort_members m where m.user_id = p_user_id;
  v_has_member := found;
  -- Admission would grandfather this account into the open cohort; the preview
  -- reads it as that cohort's new member instead of enrolling it.
  if not v_has_member
    and v_controls.existing_accounts_before is not null
    and v_controls.cohort_enabled
    and now() < v_controls.cohort_ends_at then
    select created_at into v_profile_created from public.profiles where id = p_user_id;
    v_would_enrol := v_profile_created is not null
      and v_profile_created < v_controls.existing_accounts_before;
  end if;

  if v_has_member or v_would_enrol then
    if v_has_member and v_member.revoked_at is not null then
      v_exit_reason := 'member_revoked';
      v_exit_at := v_member.revoked_at;
    elsif not v_controls.cohort_enabled then
      v_exit_reason := 'cohort_paused';
    elsif now() >= v_controls.cohort_ends_at then
      v_exit_reason := 'cohort_ended';
      v_exit_at := v_controls.cohort_ends_at;
    elsif v_has_member and now() >= v_member.expires_at then
      v_exit_reason := 'member_expired';
      v_exit_at := v_member.expires_at;
    else
      select * into v_room from public.free_usage_class_room('early_access', p_provider);
      if v_room.room_microusd is null then
        v_exit_reason := 'budget_unconfigured';
      elsif v_room.room_microusd <= 0 then
        v_exit_reason := 'budget_exhausted';
        v_exit_at := v_room.binding_reset_at;
      else
        return query select 'admit'::text, null::text, null::timestamptz;
        return;
      end if;
    end if;
  end if;

  v_mode := coalesce(v_controls.outside_cohort_mode, p_outside_default);
  if v_mode is distinct from 'provisional_free' then
    return query select 'refuse'::text, coalesce(v_exit_reason, 'waitlist'), v_exit_at;
    return;
  end if;

  if v_controls.provisional_five_hour_microusd is null
    or v_controls.provisional_weekly_microusd is null
    or v_controls.provisional_monthly_microusd is null then
    return query select 'refuse'::text, 'provisional_unconfigured'::text, v_exit_at;
    return;
  end if;

  select * into v_room from public.free_usage_class_room('public_free', p_provider);
  if v_room.room_microusd is null or v_room.room_microusd <= 0 then
    return query select 'refuse'::text, 'public_budget_exhausted'::text,
      coalesce(v_room.binding_reset_at, v_exit_at);
    return;
  end if;
  return query select 'admit'::text, null::text, null::timestamptz;
end;
$$;

revoke all on function public.free_usage_admission_preview(text, text, text, text) from public;
grant execute on function public.free_usage_admission_preview(text, text, text, text) to app_rls;

commit;
