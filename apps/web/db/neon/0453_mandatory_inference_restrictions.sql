-- =============================================================================
-- Migration 0453: mandatory inference restrictions survive a deploy rollback
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a route held for a legal, privacy, security or qualification reason
--          was held only by the compiled model catalog, so rolling a
--          deployment back to an older catalog reopened it (policy finding
--          W16). The effective restriction set is now the running catalog's
--          own restrictions plus every active row here, and a row reaches
--          this table the first time any instance runs a catalog that holds
--          the subject. An older catalog can therefore add nothing back.
--
-- Shape  : one row per imposition. `revision` values come from one sequence,
--          so the store's revision (the greatest imposed or lifted revision)
--          only grows; a reader that has seen a higher revision rejects a
--          lower answer. A restriction is lifted, never deleted: the lift sets
--          the lift columns once, with the actor and a reason, under a new
--          revision, and the platform-admin API records an audit event for it.
--          The trigger refuses DELETE and every other UPDATE for every role;
--          only the table owner can empty the table at all.
--
-- Access : service context only, like the feature flag store (0211): no
--          privilege for app_rls.
--
-- Empty  : creates an empty table; the first instance on the new code fills
--          it from the catalog it runs.
--
-- Depends: none
-- =============================================================================

begin;

create sequence public.mandatory_inference_restriction_revision as bigint;

create table public.mandatory_inference_restrictions (
  id bigint generated always as identity primary key,
  subject_kind text not null check (
    subject_kind in ('route', 'model', 'developer', 'operator', 'gateway')
  ),
  subject_id text not null check (char_length(subject_id) between 1 and 200),
  reason text not null check (char_length(reason) between 1 and 500),
  source text not null check (source in ('catalog', 'operator')),
  imposed_revision bigint not null
    default nextval('public.mandatory_inference_restriction_revision'),
  imposed_at timestamptz not null default now(),
  imposed_by text check (imposed_by is null or char_length(imposed_by) between 1 and 255),
  lifted_revision bigint,
  lifted_at timestamptz,
  lifted_by text check (lifted_by is null or char_length(lifted_by) between 1 and 255),
  lift_reason text check (lift_reason is null or char_length(lift_reason) between 1 and 500),
  constraint mandatory_inference_restrictions_lift_complete check (
    (lifted_revision is null and lifted_at is null and lifted_by is null and lift_reason is null)
    or (lifted_revision is not null and lifted_at is not null and lifted_by is not null
        and lift_reason is not null and lifted_revision > imposed_revision)
  ),
  constraint mandatory_inference_restrictions_operator_has_actor check (
    source = 'catalog' or imposed_by is not null
  )
);

alter sequence public.mandatory_inference_restriction_revision
  owned by public.mandatory_inference_restrictions.imposed_revision;

create unique index mandatory_inference_restrictions_one_active
  on public.mandatory_inference_restrictions (subject_kind, subject_id)
  where lifted_revision is null;

create index mandatory_inference_restrictions_subject
  on public.mandatory_inference_restrictions (subject_kind, subject_id);

revoke all on public.mandatory_inference_restrictions from public, app_rls;
revoke all on sequence public.mandatory_inference_restriction_revision from public, app_rls;

create function public.mandatory_inference_restrictions_lift_only()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'mandatory_inference_restrictions rows are lifted, never deleted'
      using errcode = 'insufficient_privilege';
  end if;
  if old.lifted_revision is not null
     or new.lifted_revision is null
     or new.id is distinct from old.id
     or new.subject_kind is distinct from old.subject_kind
     or new.subject_id is distinct from old.subject_id
     or new.reason is distinct from old.reason
     or new.source is distinct from old.source
     or new.imposed_revision is distinct from old.imposed_revision
     or new.imposed_at is distinct from old.imposed_at
     or new.imposed_by is distinct from old.imposed_by then
    raise exception 'a mandatory inference restriction can only be lifted, once'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger mandatory_inference_restrictions_lift_only
  before update or delete on public.mandatory_inference_restrictions
  for each row
  execute function public.mandatory_inference_restrictions_lift_only();

comment on table public.mandatory_inference_restrictions is
  'Inference restrictions that a deploy rollback cannot reopen: effective = running catalog restrictions plus active rows. Lifted by an audited admin action under a new revision, never deleted.';

commit;
