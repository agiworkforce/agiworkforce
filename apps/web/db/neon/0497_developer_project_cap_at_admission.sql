-- =============================================================================
-- Migration 0497: a developer project's credit limit is checked at admission
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : A project's monthly limit was read before the request reserved its
--          cost, and the reservation learned which API key it belonged to in a
--          later statement. So requests sent together all read the same total
--          and were all admitted. And what a request starts on its own (a web
--          search, a sandbox) was never tied to the key, so its cost was
--          missing from the project's limit and from usage per key.
--
-- What   : a request row takes its API key as it is written, from the
--          transaction-local setting agi.developer_api_key_id, or from the
--          request named by agi.managed_usage_parent_key when it runs inside
--          one. managed_usage_platform_admission_microusd, which runs under the
--          account's admission lock, refuses a key's request on bought or given
--          credits once its project has spent its limit this UTC month. Held
--          amounts count, so the request that reaches the limit is the last one
--          admitted. A request lease recovery closed (outcome_unknown) counts at
--          the cost recovery booked. Usage a plan pays for has no amount in credits and does
--          not count. The daily breaker that function used to be (0459) keeps
--          its body as managed_usage_plan_breaker_admission_microusd.
--
--          The settings travel in the statement that reserves, as the breaker's
--          own bound does (0441). Code from before this migration sends none,
--          and every request is then admitted as before.
--
-- Access : both functions run as their owner: a key's rows can lie in several
--          workspaces, and its project's limit counts all of them. Every read
--          names the account the request is for.
--
-- Empty  : no existing row is touched.
--
-- Depends: 0321 (developer_projects, api_key_id), 0432 (hooked reservations),
--          0459 (the breaker's body)
-- Reverse: down/0497_developer_project_cap_at_admission.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

create or replace function public.attribute_managed_usage_to_developer_key()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_key text := nullif(current_setting('agi.developer_api_key_id', true), '');
  v_parent text := nullif(current_setting('agi.managed_usage_parent_key', true), '');
begin
  if v_key is not null then
    select key_row.id into new.api_key_id
      from public.api_keys key_row
     where key_row.id = v_key::uuid
       and key_row.user_id = new.user_id;
  else
    select parent.api_key_id into new.api_key_id
      from public.managed_usage_requests parent
     where parent.user_id = new.user_id
       and parent.idempotency_key = v_parent;
  end if;
  return new;
end;
$$;

revoke all on function public.attribute_managed_usage_to_developer_key() from public, app_rls;

drop trigger if exists managed_usage_requests_developer_key on public.managed_usage_requests;
create trigger managed_usage_requests_developer_key
  before insert on public.managed_usage_requests
  for each row
  when (
    new.api_key_id is null
    and (
      nullif(current_setting('agi.developer_api_key_id', true), '') is not null
      or nullif(current_setting('agi.managed_usage_parent_key', true), '') is not null
    )
  )
  execute function public.attribute_managed_usage_to_developer_key();

alter function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) rename to managed_usage_plan_breaker_admission_microusd;

create function public.managed_usage_platform_admission_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_parent_request_id uuid,
  p_operation text,
  p_estimated_cost_microusd bigint,
  p_is_overage boolean,
  p_is_flagship boolean
)
returns table(
  decision text,
  error_code text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_claim text := public.current_app_user_id();
  v_key text := nullif(current_setting('agi.developer_api_key_id', true), '');
  v_microusd_per_credit bigint :=
    nullif(current_setting('agi.microusd_per_credit', true), '')::bigint;
  v_project_id uuid;
  v_limit bigint;
  v_spent bigint;
begin
  if v_claim is not null and v_claim <> '' and v_claim is distinct from p_user_id then
    raise exception using errcode = '42501', message = 'platform admission for another account';
  end if;

  if v_key is not null
    and (p_operation = 'extra_usage' or (p_operation = 'reserve' and p_is_overage)) then
    select project.id, project.monthly_credit_limit into v_project_id, v_limit
      from public.api_keys key_row
      join public.developer_projects project
        on project.id = key_row.project_id
       and project.user_id = key_row.user_id
     where key_row.id = v_key::uuid
       and key_row.user_id = p_user_id
       and project.monthly_credit_limit is not null;
    if found then
      select coalesce(sum(
               case
                 when request_row.status = any (array['completed', 'outcome_unknown'])
                   then coalesce(request_row.actual_cost_microusd, 0)
                 when request_row.status = any (
                   array['reserving', 'reserved', 'provider_started']
                 ) then coalesce(request_row.estimated_cost_microusd, 0)
                 else 0
               end
             ), 0)::bigint
        into v_spent
        from public.managed_usage_requests request_row
        join public.api_keys key_row
          on key_row.id = request_row.api_key_id
         and key_row.user_id = request_row.user_id
       where request_row.user_id = p_user_id
         and key_row.project_id = v_project_id
         and request_row.is_overage
         and request_row.created_at >= date_trunc('month', now(), 'UTC');
      if v_microusd_per_credit is null or v_spent >= v_limit * v_microusd_per_credit then
        return query select
          'developer_project_limit'::text,
          'DEVELOPER_PROJECT_LIMIT_REACHED'::text;
        return;
      end if;
    end if;
  end if;

  return query
  select breaker.decision, breaker.error_code
    from public.managed_usage_plan_breaker_admission_microusd(
      p_user_id, p_idempotency_key, p_parent_request_id, p_operation,
      p_estimated_cost_microusd, p_is_overage, p_is_flagship
    ) breaker;
end;
$$;

revoke all on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) from public;
grant execute on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) to app_rls;

comment on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) is
  'Platform admission, under the account''s admission lock: refuses an API key''s request on credits once its developer project has spent its monthly credit limit, then asks the per-plan daily breaker (managed_usage_plan_breaker_admission_microusd). Zero rows admit.';

commit;
