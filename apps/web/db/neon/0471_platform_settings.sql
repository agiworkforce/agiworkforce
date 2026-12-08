-- =============================================================================
-- Migration 0471: the governed settings registry's store
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : D-2026-12-08-11 (docs/decisions/2026-12-08-staff-console-roles.md).
--          Every runtime-tunable value has an owner, a type, bounds, a default,
--          the role that may change it, an audit record and a rollback. The
--          definitions live in code (apps/web/features/admin/lib/settings-definitions.ts);
--          this table holds only the value an operator stored over a
--          definition's default. The platform levers hold on and off, whose
--          store (the flag tables) cannot carry a decimal such as 1.25, an
--          integer outside a variant name or a list; staff_limits has one typed
--          column per limit and needs a migration for each new one. One
--          key and value table lets a new setting be a definition and no
--          migration.
--
-- Shape  : one row per overridden key. No row means no override: the setting
--          resolves to its deployment variable, then to its declared default.
--          value is JSON (a number, a boolean, a string or an array of strings);
--          the type and bounds belong to the definition, which the web app
--          checks on every write and on every read, so a stored value that no
--          longer fits is ignored and the default stands. version counts the
--          changes to one key. The actor and the before-and-after history are in
--          security_audit_logs, written in the same transaction as the change.
--
-- Access : none to app_rls, forced row-level security with no policy: the
--          application reads and writes it only through the service connection,
--          from apps/web/lib/server/settings-registry.ts, in the staff_limits
--          shape, so a customer session cannot edit a setting.
--
-- Empty  : starts empty; every setting begins at its default.
--
-- Depends: 0037 (app_rls)
-- =============================================================================

begin;

create table if not exists public.platform_settings (
  key text primary key
    check (key ~ '^[A-Za-z][A-Za-z0-9_]{1,63}$'),
  value jsonb not null
    check (jsonb_typeof(value) in ('number', 'boolean', 'string', 'array')),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.platform_settings is
  'The value an operator stored over a registry setting''s default, one row per key. No row means no override. The definition (type, bounds, owner) is in code; each change is an audit event with the old and new value.';

revoke all on public.platform_settings from public, app_rls;

alter table public.platform_settings enable row level security;
alter table public.platform_settings force row level security;

commit;
