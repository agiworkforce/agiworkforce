-- =============================================================================
-- Migration 0469: staff roles, the test-account registry and the staff limits
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the founder console is platform-admin only. The founder asked for
--          five staff roles under him (support, finance, operations,
--          engineering, analyst) on the company domain, each with a bounded
--          slice of the console, and for money and usage changes to stay inside
--          limits he sets. Decisions: docs/decisions/2026-12-08-staff-console-roles.md,
--          design: docs/specs/ceo-dashboard/staff-roles.md.
--
-- Shape  : staff_roles is the CEO's grant of one role to one account. A grant
--          is never edited into a revocation history: a revoked row keeps who
--          revoked it and when, and a partial unique index allows one active
--          role per account, so a role change is a revoke plus a new grant.
--          Holding a row is not access by itself: the web app also requires a
--          verified primary email on a configured company domain and an active
--          account, read on every request.
--
--          test_accounts is the registry of accounts that may carry a plan or
--          model override (a later migration adds those columns). An entry is
--          removed by dating it, never deleted, so the history survives.
--
--          staff_limits is one row, the run-time owner of what each role may do
--          in one action or one day, in the shape of free_usage_controls. The
--          column defaults are the declared defaults (support grants up to $50
--          per action and resets usage 20 times a day; finance grants up to
--          $500 and refunds up to $100), plus a total a role may pay out in one
--          UTC day across every money action (support $100, finance $1,000)
--          and a count of the plan, upgrade-access and usage-promotion changes
--          Finance may make in a day (20). Money is micro-dollars, as the credit
--          ledger stores it. Changes are audited with the old and new value by
--          the web app in the same transaction as the change, and a rollback
--          restores the last recorded value.
--
--          staff_limit_usage counts what each staff member has used today, by
--          UTC calendar day: actions for a count limit, micro-dollars for a
--          money total, so it is a bigint. The web app increments it in the
--          same transaction as the write it limits, so a refused write leaves
--          no count behind. A write that cannot share a transaction (a refund,
--          which calls the payment provider) reserves first and gives the
--          amount back if the write fails.
--
-- Access : nothing is granted to app_rls on any of the four tables, and each
--          is behind forced row-level security with no policy. The application
--          reads and writes them only through the service connection, from the
--          audited functions in apps/web/lib/server/staff-access.ts and
--          staff-limits.ts, so a customer session, which runs as app_rls, and a
--          staff member's own request cannot edit a role, a limit or a count.
--
-- Empty  : the three tables start empty and the limits table gets its one row,
--          so nobody holds a role until the CEO grants one.
--
-- Depends: 0037 (profiles, app_rls)
-- =============================================================================

begin;

create table if not exists public.staff_roles (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  role text not null
    check (role in ('support', 'finance', 'operations', 'engineering', 'analyst')),
  granted_by text not null check (char_length(granted_by) between 1 and 255),
  granted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by text check (revoked_by is null or char_length(revoked_by) between 1 and 255),
  constraint staff_roles_revocation_is_complete
    check ((revoked_at is null) = (revoked_by is null)),
  constraint staff_roles_revocation_follows_grant
    check (revoked_at is null or revoked_at >= granted_at)
);

comment on table public.staff_roles is
  'The CEO''s grant of one staff role to one account. Active while revoked_at is null. Access also needs a verified company email and an active account, checked on every request.';
comment on column public.staff_roles.granted_by is
  'The platform operator who granted the role. No foreign key: the record outlives the operator''s account.';

create unique index if not exists staff_roles_one_active_role_per_account
  on public.staff_roles (user_id)
  where revoked_at is null;

create index if not exists staff_roles_account_history
  on public.staff_roles (user_id, granted_at desc);

create table if not exists public.test_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 280),
  created_by text not null check (char_length(created_by) between 1 and 255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by text check (removed_by is null or char_length(removed_by) between 1 and 255),
  constraint test_accounts_removal_is_complete
    check ((removed_at is null) = (removed_by is null)),
  constraint test_accounts_removal_follows_creation
    check (removed_at is null or removed_at >= created_at)
);

comment on table public.test_accounts is
  'Accounts flagged as test accounts by the CEO or Engineering. Only a registered, not removed, account may carry a plan or model override.';

create unique index if not exists test_accounts_one_active_entry_per_account
  on public.test_accounts (user_id)
  where removed_at is null;

create table if not exists public.staff_limits (
  id boolean primary key default true check (id),
  support_grant_max_microusd bigint not null default 50000000
    check (support_grant_max_microusd >= 0),
  support_money_total_microusd_per_day bigint not null default 100000000
    check (support_money_total_microusd_per_day >= 0),
  support_usage_resets_per_day integer not null default 20
    check (support_usage_resets_per_day >= 0),
  finance_grant_max_microusd bigint not null default 500000000
    check (finance_grant_max_microusd >= 0),
  finance_refund_max_microusd bigint not null default 100000000
    check (finance_refund_max_microusd >= 0),
  finance_money_total_microusd_per_day bigint not null default 1000000000
    check (finance_money_total_microusd_per_day >= 0),
  finance_plan_changes_per_day integer not null default 20
    check (finance_plan_changes_per_day >= 0),
  test_account_override_days integer not null default 30
    check (test_account_override_days between 1 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.staff_limits is
  'One row: what each staff role may do in one action or one day, including a daily total across its money actions. Money in micro-dollars. The column defaults are the declared defaults; each change is an audit event with the old and new value.';

insert into public.staff_limits (id) values (true) on conflict (id) do nothing;

create table if not exists public.staff_limit_usage (
  actor_user_id text not null references public.profiles(id) on delete cascade,
  limit_key text not null check (limit_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  usage_day date not null,
  used bigint not null check (used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (actor_user_id, limit_key, usage_day)
);

comment on table public.staff_limit_usage is
  'What one staff member has used of a per-day limit on one UTC calendar day: actions, or micro-dollars for a money total. Incremented in the same transaction as the write it limits.';

drop trigger if exists set_staff_roles_updated_at on public.staff_roles;
create trigger set_staff_roles_updated_at
  before update on public.staff_roles
  for each row execute function public.set_row_updated_at();

drop trigger if exists set_test_accounts_updated_at on public.test_accounts;
create trigger set_test_accounts_updated_at
  before update on public.test_accounts
  for each row execute function public.set_row_updated_at();

drop trigger if exists set_staff_limits_updated_at on public.staff_limits;
create trigger set_staff_limits_updated_at
  before update on public.staff_limits
  for each row execute function public.set_row_updated_at();

drop trigger if exists set_staff_limit_usage_updated_at on public.staff_limit_usage;
create trigger set_staff_limit_usage_updated_at
  before update on public.staff_limit_usage
  for each row execute function public.set_row_updated_at();

revoke all on public.staff_roles from public, app_rls;
revoke all on public.test_accounts from public, app_rls;
revoke all on public.staff_limits from public, app_rls;
revoke all on public.staff_limit_usage from public, app_rls;

alter table public.staff_roles enable row level security;
alter table public.staff_roles force row level security;
alter table public.test_accounts enable row level security;
alter table public.test_accounts force row level security;
alter table public.staff_limits enable row level security;
alter table public.staff_limits force row level security;
alter table public.staff_limit_usage enable row level security;
alter table public.staff_limit_usage force row level security;

commit;
