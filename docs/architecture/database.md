# Database

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

How the Managed Cloud database is reached, scoped and changed, and what it holds. It covers the
server Postgres that `apps/web` owns; the entity model below is the map of its main tables. The desktop's on-device store is described in `desktop-local-runtime.md`; which
data may cross between Local, BYOK and Managed Cloud is owned by `trust-boundaries.md`.

## What owns what

| Concern                                  | Owner                                                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Persistence contract (`DatabaseAdapter`) | `packages/platform/data-layer/src/types.ts`                                                                           |
| Adapter selection from the environment   | `packages/platform/data-layer/src/factory.ts` (`createDatabaseClient`)                                                |
| Neon and plain Postgres adapters         | `packages/platform/data-layer/src/adapters/neon.ts`, `packages/platform/data-layer/src/adapters/postgres.ts`          |
| Tenant-scope statements and role switch  | `packages/platform/data-layer/src/adapters/sql-session.ts`                                                            |
| Refusing a shared database in dev/test   | `packages/platform/data-layer/src/environment-isolation.ts`                                                           |
| Search storage contract                  | `packages/platform/data-layer/src/search/index.ts` (the `@agiworkforce/data-layer/search` entry)                      |
| Web composition root, unscoped handles   | `apps/web/lib/server/neon-db.ts` (`getNeonDb`, `getStripeWebhookDb`)                                                  |
| Web composition root, user-scoped handle | `apps/web/lib/server/rls-db.ts` (`getUserScopedDb`, `getVerifiedBearerUserScopedDb`)                                  |
| Scope claimed by trusted server code     | `apps/web/lib/server/claimed-user-scope-db.ts` (`createClaimedUserScopedDb`)                                          |
| Pool sizes per handle                    | `apps/web/lib/server/db-pool-tuning.ts`                                                                               |
| Schema                                   | the numbered SQL chain in `apps/web/db/neon/`, reversals in its `down/` directory (`apps/web/db/neon/down/README.md`) |
| Migration runner and ledger              | `scripts/neon-migrate.mjs` over `scripts/lib/neon-migrations.mjs` (`pnpm db:migrate`)                                 |
| Prose corrections to applied migrations  | `apps/web/db/neon/CORRECTIONS.md`                                                                                     |
| User-owned table inventory for guards    | `scripts/lib/db-isolation-tables.mjs`                                                                                 |

Web application code does not import a driver or a concrete adapter; it receives a
`DatabaseAdapter` from the web composition root. Changing host is provider selection plus credentials
(`AGI_DATABASE_PROVIDER` of `neon` or `postgres`, and `AGI_DATABASE_URL`); nothing else changes.

## Roles and row level security

Two database roles matter at runtime.

- **The connecting role** owns the schema. On Neon it carries `BYPASSRLS`, so a query on it skips
  every policy. Migrations and deliberately unscoped service work run on it.
- **`app_rls`** is `NOLOGIN NOBYPASSRLS` with DML grants only, created by
  `apps/web/db/neon/0037_rls_user_isolation.sql`. A user-scoped query switches to it with
  `SET LOCAL ROLE app_rls` inside its own transaction, so every policy applies.

Policies read the tenant scope from two transaction-local settings:

| Setting                    | SQL accessor                   | Meaning                                  |
| -------------------------- | ------------------------------ | ---------------------------------------- |
| `request.jwt.claim.sub`    | `public.current_app_user_id()` | the account the request acts for         |
| `request.jwt.claim.org_id` | `public.current_app_org_id()`  | the active workspace, empty for personal |

`public.current_app_org_role()` reads the caller's role from `organization_members` for the active
workspace, active memberships only; a forged claim cannot grant a role, because the role is read
from the table (`apps/web/db/neon/0272_active_membership_authorization.sql`).
`public.app_row_is_visible(row_user_id, row_org_id)` in the same migration is the shared tenancy
predicate: a row is visible to its owner inside the matching workspace scope (and only while the
owner is an active member), or to a member holding the `content.govern` permission in that
workspace. The organization binding is a scope selector, never a grant.

## Entity model

As of 2026-12-26 the chain in `apps/web/db/neon/` runs from 0001 to 0491. The 2026-12-05 count, taken at 0463, was roughly 290 tables
(297 `CREATE TABLE` names counted from the text, less three later dropped); it was not recounted for 0464 to 0491. This
section names the families that stay stable as migrations are added; the table-level answer for any one
store is `docs/architecture/RETENTION_MATRIX.md` (generated, one row per store with its data class, what
erases it and its maximum age) and the creating migration, found with
`grep -il "create table.*<name>" apps/web/db/neon/*.sql`.

### Who owns a row

- **A person** is `profiles.id` (0002), a text identity-provider subject. 0019 and 0031 removed the
  last mapping layer, so every `user_id` column stores that same string, and `identities` (0174) maps
  a (provider, subject) pair to it for a future second provider. A `user_id` is text and the foreign key
  to `profiles` is not uniform: the oldest content tables (conversations, projects, memories) hold a bare
  text owner, and newer tables often reference `profiles(id)`. Erasure therefore does not rely on foreign
  keys alone; it walks the inventories in `apps/web/lib/server/account-erasure.ts`.
- **A workspace** is `organizations` (0015) with `organization_members` (primary key organization and
  user, a role, and a status from 0234). Roles come from `organization_roles` (built-in rows have a null
  organization) and are assigned per member through `organization_member_roles` and per SCIM group
  (`scim_groups`, 0084) through `organization_group_roles`, all three created in 0200; 0272 makes
  only active memberships count.
- **Personal or workspace-owned** is one nullable column: `organization_id` is null for a personal row and
  names the owning workspace otherwise, referencing `organizations` with `ON DELETE CASCADE` (0073).
  0073 added it to conversations, projects, artifacts, memories, media, scheduled tasks, cloud agent runs,
  connectors, API keys and the usage tables; later content tables carry the same pair from their first
  migration. Nothing is backfilled, so a pre-0073 row is personal.

### Main entities

```mermaid
erDiagram
  profiles ||--o| subscriptions : "user_id, unique (0003)"
  profiles ||--o{ user_agents : "user_id"
  organizations ||--o{ organization_members : "organization_id, cascade"
  organizations ||--o{ organization_roles : "custom roles"
  organizations ||--o{ web_conversations : "organization_id, null = personal"
  organizations ||--o{ user_projects : "organization_id, null = personal"
  organizations ||--o{ user_memories : "organization_id, null = personal"
  organizations ||--o{ scheduled_tasks : "organization_id, null = personal"
  web_conversations ||--o{ web_messages : "conversation_id, cascade"
  web_conversations ||--o{ cloud_agent_runs : "conversation_id, cascade"
  cloud_agent_runs ||--o| councils : "run_id, cascade"
  user_projects ||--o{ project_knowledge_files : "project_id, cascade"
  scheduled_tasks ||--o{ scheduled_task_runs : "task_id, cascade"
  token_credits ||--o{ credit_transactions : "credit_account_id"
```

| Family                   | Main tables (first migration)                                                                                                                                              | Scope and boundary                                                                                                                                                                                                                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts and identity    | `profiles` (0002), `identities` (0174), `user_settings` (0028), `device_registrations` (0207), account security tables (0338)                                              | Owner only; account security rows cascade from `profiles`                                                                                                                                                                                                                                                     |
| Conversations            | `web_conversations`, `web_messages` (0001), branches and message variants (0078, 0156)                                                                                     | Owner or workspace governor; messages inherit through the conversation; `server_version` sync cursor (0038)                                                                                                                                                                                                   |
| Projects and knowledge   | `user_projects` (0006), `project_knowledge_files` (0006), knowledge objects and versions (0098, 0419)                                                                      | Owner or workspace; sharing and editor writes added in 0090, 0217, 0315                                                                                                                                                                                                                                       |
| Memory and context       | `user_memories` (0010, project scope 0135, lifecycle 0203), retrieval index (0202), context manifests (0252)                                                               | Owner or workspace                                                                                                                                                                                                                                                                                            |
| Files and artifacts      | `media_assets` (0036), chat file intakes (0422), `web_artifacts` (0039), `published_artifacts` (0095), live artifacts (0380)                                               | Owner or workspace; bytes live in object storage, rows hold the keys                                                                                                                                                                                                                                          |
| Agents and automation    | `scheduled_tasks` (0009), `cloud_agent_runs` (0061), `cloud_code_sessions` (0075), `user_agents` (0370, 0454), background jobs (0208), councils (0491)                     | Owner or workspace; run children cascade from the run                                                                                                                                                                                                                                                         |
| Connectors and plugins   | `user_connectors` (0048), custom connectors (0052), OAuth broker (0097), plugin registry (0096), org plugins (0326)                                                        | Owner or workspace; workspace policy tables are governance tables                                                                                                                                                                                                                                             |
| Plans, credits and usage | `subscriptions` (0003), `token_credits`, `credit_transactions` (0004), `managed_usage_requests` (0056), Free budget ledger (0440, 0463)                                    | Owner, except the Free budget ledger: platform tables with all `app_rls` privileges revoked (0440:151-163), reached only through `security definer` functions such as `free_usage_admit`; three of its four tables have no owner column. The plan key is a billing catalog key (0442); the catalog is in code |
| Workspace governance     | `organization_admin_policies` (0076), spend limits (0142, 0436), audit destinations (0143), permission grid (0200), SSO and SCIM (0076, 0083, 0084)                        | Workspace permission; 0144 revokes the scoped role's write on six tables, the others are written by the scoped role under a permission policy (0200)                                                                                                                                                          |
| Evidence and compliance  | `security_audit_logs` (0014), `enterprise_audit_events` (0076), `consent_records` (0113), `data_rights_requests` (0114), `legal_holds` (0138), `erasure_tombstones` (0103) | Append-only or owner-written; `legal_holds` is write-protected as a governance table (0144); see below                                                                                                                                                                                                        |
| Platform cost records    | `provider_cost_events`, `cogs_adjustments` (0127)                                                                                                                          | Cross-tenant by design (`CROSS_TENANT_TABLES`, `scripts/check-db-isolation.mjs`); written and read by service code on the unscoped handle; kept with the person detached on erasure                                                                                                                           |
| Migration state          | `schema_migrations`, `schema_migration_deployments`                                                                                                                        | Runner only                                                                                                                                                                                                                                                                                                   |

### Tenancy and the row level security boundary

Every user-owned table is in `scripts/lib/db-isolation-tables.mjs`, which `check:db-isolation` reads; a
table with a user column but no tenant is declared with its reason in `CROSS_TENANT_TABLES`
(`scripts/check-db-isolation.mjs`). A table sits in one of five classes.

1. **Owner and workspace content** (conversations, projects, memories, artifacts, media, schedules, runs,
   connectors). The policy is `app_row_is_visible(user_id, organization_id)` for reads and
   `app_row_is_writable` for writes (0073, 0110, 0272). Only the owner writes, and only in the active
   workspace scope while an active member; a workspace member holding `content.govern` can read. One
   exception: a member given the per-member editor grant on a shared project can update
   `user_projects` and insert, update and delete its `project_knowledge_files` (0217).
2. **Child tables** carry no owner column and inherit through their parent, for example `web_messages`
   through `web_conversations` (0037). The council tables (0491: `councils`, `council_agents`,
   `council_tasks`, `council_messages`, `council_artifacts`) carry `user_id` so that only the owner
   writes, and read through `cloud_agent_runs`, so workspace scope and `content.govern` follow the run.
   Every key between them carries `run_id`, so a row names only an agent or task of its own council.
   `council_presets` belongs to its owner in one workspace and no one else reads it.
3. **Governance tables** hold workspace settings. 0144 revoked the scoped role's write on six of them
   (`legal_holds`, `organization_retention_sweeps`, `organization_model_policies`,
   `organization_connector_policies`, `organization_spend_limits`, `organization_audit_destinations`),
   so those change through the service handle after an application permission check. Others keep
   scoped-role write policies gated by a workspace permission: `organization_admin_policies` on
   `policy.manage`, the role tables on `roles.manage` and `sso_connections` on `identity.manage` (0200).
4. **Evidence tables** refuse update and delete by row trigger for every role except the table owner,
   because a privilege `REVOKE` alone can be undone silently by a later re-grant or by 0037's default
   privileges on a new table (0291): `security_audit_logs` (0043, 0123), the consent ledger (0116) and
   eight further tables (0291).
5. **Cross-tenant platform tables** have a user column but no tenant to scope a read to, and are
   declared with a reason in `CROSS_TENANT_TABLES`. The cost tables `provider_cost_events` and
   `cogs_adjustments` (0127) are here: the registry reason states every read is a platform-wide aggregate.
   No migration enables row level security on them or revokes `app_rls` privileges, so 0037's default
   privileges leave them reachable by the scoped role (read from migration text, not a live grants
   query). The Free budget ledger (0440) is the contrasting pattern: all `app_rls` privileges revoked.

A new table must enable row level security with a policy, or carry a registry reason
(`check:migration-table-privileges`); the chain does not guarantee this for every older table. `pnpm db:rls-probe` checks only its fixed
`RLS_TABLES` list (`apps/web/scripts/rls-probe.mjs:58`), which excludes the cost tables, so for any
other table a grants and policy query against the target database answers it. The unscoped owner handle bypasses policies and is the reason `check:rls-boundary`
exists. Unset scope fails closed: both accessors return null, so an unbound request sees nothing.

### Retention and erasure

Five mechanisms, all driven from code and listed per store in the retention matrix.

| Mechanism               | Rule                                                                                                                                                                                                                                | Owner                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Soft delete, then purge | Conversations, messages, artifacts, projects, knowledge files and media keep a tombstone for 30 days (0239 adds the purge indexes)                                                                                                  | `apps/web/lib/resources/deletion-policies.ts`; cron `/api/cron/purge-soft-deleted-resources`                                                                                                         |
| Account erasure         | A request schedules deletion 24 hours ahead and the user can sign in and cancel from Settings inside that window (`apps/web/lib/server/account-deletion-cancellation.ts`); then the daily cron erases and writes a tombstone (0103) | `apps/web/app/api/user/delete-account/route.ts`, `apps/web/lib/server/account-erasure.ts`                                                                                                            |
| Workspace erasure       | A 14-day cooling period (0162), then the cron erases the workspace; audit events are retained after it (0167)                                                                                                                       | `apps/web/lib/server/organization-deletion.ts`, `apps/web/lib/server/organization-erasure.ts`                                                                                                        |
| Age limits              | Some records age out on their own: usage events, credit transactions and settlement jobs, security audit logs, signaling sessions                                                                                                   | `apps/web/lib/billing/financial-record-retention.ts`, `apps/web/lib/server/security-log-retention.ts`; signaling sessions by the expiry sweep in `services/signaling-server/src/expired-pairings.ts` |
| Workspace retention     | Opt-in per workspace (0138), suspended by `legal_holds` for a whole workspace or one member; a sweep fails closed when holds cannot be read                                                                                         | `apps/web/lib/services/retention-service.ts`; crons `enforce-workspace-retention`, `enforce-domain-retention`                                                                                        |

Erasure walks three inventories in `account-erasure.ts`: `USER_SCOPED_TABLES` (rows deleted),
`ANONYMIZED_USER_COLUMNS` (the row stays, the person is detached) and `UNDELETED_USER_TABLES` (kept, each
with a stated reason). The matrix renders the data class of every store: customer content, derived
content, operational record, audit trail or telemetry. The age limits live in the code files above, not
here. Backups and point-in-time restore are owned by `docs/runbooks/database-backup-restore.md`; the
tombstone table exists so a restore that resurrects an erased person is erased again.

## Data flow: one scoped query

1. A route asks `apps/web/lib/server/rls-db.ts` for a handle. It authenticates the caller through
   `apps/web/lib/api-auth.ts` (see `auth-and-authorization.md`) and resolves the active workspace
   with `resolveActiveOrganizationId` in `apps/web/lib/services/active-workspace-service.ts`.
2. For a verified session token the handle is `getRlsCapableDb().withUser(token).withOrg(orgId)`.
   `withUser` decodes the token's subject without verifying it, so both adapters refuse it unless
   constructed with `unsafeAllowUnverifiedJwtSubject: true`; `rls-db.ts` is the one caller that
   opts in, and only after the identity provider verified the token.
3. For an API key, and for paths where the server already holds a verified account id, the handle
   is `createClaimedUserScopedDb(getNeonDb(), { userId, organizationId })`. It validates the scope
   shape, refuses `withUser`, and binds the same role and settings inside each transaction.
4. Each query on a scoped handle runs as `BEGIN; SET LOCAL ROLE app_rls`, then
   `set_config(..., true)` for both settings, then the statement, then `COMMIT`. Every binding is
   transaction-local, so `COMMIT` or `ROLLBACK` clears it and a pooled connection cannot carry one
   request's tenant into the next checkout.
5. `transaction(fn)` opens one scoped transaction for several statements. A nested
   `transaction()` on the handle passed to `fn` throws on both adapters, and a fake used in tests
   must throw the same way (`docs/development/troubleshooting.md`).

Unscoped handles exist for work that has no single user: webhooks, sweeps, cross-tenant
administration and identity resolution. `getStripeWebhookDb` has its own pool so a slow billing
provider cannot starve the account-status check every cookie request runs.

## Schema changes

The chain in `apps/web/db/neon/` is append-only and checksummed. `scripts/lib/neon-migrations.mjs`
records each applied file with its SHA-256 checksum in `public.schema_migrations` and takes a
Postgres advisory lock while applying, so two runners cannot interleave. A change is the next
numbered file, never an edit to an applied one, not even to a comment. A correction to the prose
inside an applied migration is recorded in `apps/web/db/neon/CORRECTIONS.md` instead.

Production apply requires `--confirm-production` (`pnpm db:migrate -- apply --target production
--confirm-production`), and an agent never runs it unless the owner asks in the current request
(`AGENTS.md` section 6). Which migrations a target has applied is answered only by
`pnpm db:migrate -- status` against that target. `scripts/config/production-migrations-applied.json`
is a recorded watermark that the guards read; it is a record, not a measurement, and has been
behind production before.

Rules the guards hold a new migration to:

- Expand, then contract: no column or table rename, no `NOT NULL` column without a default, no
  add and drop on one table in a single migration, because the running release still uses the old
  shape.
- From migration 0097 on, every forward file ships a reversal in `apps/web/db/neon/down/`.
- A header that says "NOT YET APPLIED" is a stale draft marker, not deployment state; the rule is
  recorded in `apps/web/db/neon/CORRECTIONS.md`.
- A new table names every privilege `app_rls` ends up with and sits behind row level security with
  a policy, or carries a stated reason. 0037 set default privileges that grant `app_rls` full DML
  on every future table, so a bare `CREATE TABLE` is reachable by the scoped role.
- Application code that reads a table or column from a migration above the applied watermark is
  declared in `scripts/config/migration-dependency-allowlist.json` until that migration is applied.

## Invariants and their guards

| Invariant                                                                                  | Enforced by                                                              |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Applied migrations never change; checksums match the ledger                                | `pnpm check:neon-migrations`, `pnpm check:migration-dependencies`        |
| Expand/contract shape, reversals, transaction framing                                      | `pnpm check:neon-migrations`                                             |
| New tables carry explicit `app_rls` privileges and a policy                                | `pnpm check:migration-table-privileges`                                  |
| Code using an unapplied migration is declared                                              | `pnpm check:migration-dependencies`                                      |
| A file reaching the `BYPASSRLS` handle and a user-owned table is allowlisted with a reason | `pnpm check:rls-boundary` (`scripts/config/rls-boundary-allowlist.json`) |
| SQL over a user-owned table names an owner or scope column                                 | `pnpm check:db-isolation`                                                |
| Membership-table SQL names its organization                                                | `pnpm check:membership-isolation`                                        |
| Scripts that write a shared database record what they wrote                                | `pnpm check:unaudited-db-writes`                                         |
| Erasure and legal holds reach every table the migrations define                            | `pnpm check:retention-graph`, `pnpm check:legal-hold-coverage`           |
| A development or test runtime reaches only a loopback database                             | `assertDatabaseEnvironmentIsolation` at adapter creation                 |
| Cross-tenant reads fail on a real database                                                 | `pnpm db:rls-probe` (runs against a database, not in the chain)          |

The `check:*` guards read source text, not a database. `pnpm db:rls-probe` is the runtime check,
and a new table needs its policy and its erasure and export classification in the same change.

## Known gaps

- `DATA-LAYER-RUNTIME-ENV-NODE-ENV-01`: `NODE_ENV=production` counts as a deployed runtime, so a
  compiled build started locally with the web env file can attach to a remote database without the
  explicit override.
- `DATA-LAYER-PER-QUERY-TRANSACTION-01`: every scoped query opens its own transaction, so a route
  with several reads pays four statements per read.
- `AUDIT-RLS-CONNECTION-REACHABILITY-01`, `AUDIT-RLS-TABLE-SOURCE-IDENTITY-01`: the RLS boundary
  guard misses connections reached through computed or wrapper calls and table names built at
  runtime.
- `AUDIT-DB-RLS-HISTORICAL-TEXT-CREDIT-01`: the isolation classification credits commented or
  disabled RLS text.
- `DESKTOP-SCHEMA-OUTSIDE-MIGRATION-CHAIN-01`: the desktop's local store creates tables outside its
  own numbered chain (a desktop concern, listed here because the rule is the same).

## Not verified here

This page was written from source on 2026-12-05. It does not state how many migrations any environment
has applied (the recorded watermark in `scripts/config/production-migrations-applied.json` read 463 on
that date), it did not run `pnpm db:rls-probe`, and the entity model is read from migration text, not
from a live schema, so a table later dropped or altered by an unread file can differ. The scoped role's reach to `provider_cost_events` and `cogs_adjustments` (class 5 above) is read from
migration text on 2026-12-05; no live grants query was run, and `pnpm db:rls-probe` does not cover them.
