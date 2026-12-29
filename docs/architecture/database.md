# Database

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

How the Managed Cloud database is reached, scoped and changed, and what it holds. It covers the
server Postgres that `apps/web` owns; the entity model below is the map of its main tables. The desktop's on-device store is described in `desktop-local-runtime.md`; which
data may cross between Local, BYOK and Managed Cloud is owned by `trust-boundaries.md`. How to write,
check and apply a migration step by step is in `knowledge-base/60-engineering/migrations.md`, and
restoring a database is in `docs/runbooks/database-backup-restore.md`.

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
| Which domain owns which table            | `packages/contracts/types/src/domain-registry.json`, held by `pnpm check:domain-ownership`                            |
| What production has applied              | `scripts/config/production-migrations-applied.json` (a record, not a measurement)                                     |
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

On 2026-12-27 the chain in `apps/web/db/neon/` runs from 0001 to 0510. Its text creates 335 tables, of
which 0031 and 0058 later drop three, so 332 remain. The migration runner adds two of its own. The 315 tables
measured on a real database with 486 migrations agree with that (`docs/runbooks/self-host.md`, "What was
proven"): 0490 creates thirteen, 0507 creates six, and the other files after 0486 create none. This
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

### Which domain owns a table

`packages/contracts/types/src/domain-registry.json` is the ownership register. It lists the product
domains (identity, billing, chat, memory, connectors, support and so on), and for each one the path that
owns it and the tables that belong to it. Every table the migrations create is claimed by exactly one
domain. `pnpm check:domain-ownership` fails on a table nobody claims, a table two domains claim, and a
claimed name no migration creates, so a new table is added to the register in the same change.

Read it in both directions. To find the code that owns a table, search the register for its name and open
the `owner` path. The role that decides is the one whose write scope covers that path
(`.agents/skills/agent-workforce/references/roster.md`); database-engineer owns the form of the table. For two shared
tables the register names the domain and not the code that runs them: `background_jobs` belongs to
`apps/web/lib/jobs`, and `slack_assistant_runs` to the Slack receiver
(`background-work-and-events.md`). To find where a feature keeps its data, open the domain. New code
outside the owner should reach the table through the owner's service, not with SQL of its own. The three
dropped tables stay in the register because the migration text still creates them.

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

Automation, support and the developer platform hang off the same people and workspaces. The keys below
are declared in 0210, 0323 and 0477.

```mermaid
erDiagram
  scheduled_tasks ||--o{ event_triggers : "task_id, cascade"
  event_triggers ||--o{ event_trigger_events : "trigger_id, cascade"
  background_jobs |o--o{ event_trigger_events : "job_id, set null"
  scheduled_task_runs |o--o{ event_trigger_events : "run_id, set null"
  support_handoff_sessions |o--o| support_tickets : "handoff_session_id, unique"
  support_tickets ||--o{ support_ticket_events : "ticket_id, cascade"
  support_tickets ||--o{ support_ticket_notes : "ticket_id, cascade"
  support_handoff_sessions ||--o{ support_tool_runs : "session_id, cascade"
  support_handoff_sessions ||--o{ support_feedback : "session_id, cascade"
  profiles ||--o{ developer_webhook_endpoints : "user_id, cascade"
  developer_webhook_endpoints ||--o{ developer_webhook_deliveries : "endpoint_id, cascade"
  developer_webhook_deliveries |o--o{ developer_webhook_deliveries : "redelivery_of, set null"
```

| Family                           | Main tables (first migration)                                                                                                                                                                                                | Scope and boundary                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts and identity            | `profiles` (0002), `identities` (0174), `user_settings` (0028), `device_registrations` (0207), account security tables (0338)                                                                                                | Owner only; account security rows cascade from `profiles`                                                                                                                                                                                                                                                                                                                                                      |
| Conversations                    | `web_conversations`, `web_messages` (0001), branches and message variants (0078, 0156)                                                                                                                                       | Owner or workspace governor; messages inherit through the conversation; `server_version` sync cursor (0038)                                                                                                                                                                                                                                                                                                    |
| Projects and knowledge           | `user_projects` (0006), `project_knowledge_files` (0006), knowledge objects and versions (0098, 0419)                                                                                                                        | Owner or workspace; sharing and editor writes added in 0090, 0217, 0315                                                                                                                                                                                                                                                                                                                                        |
| Memory and context               | `user_memories` (0010, project scope 0135, lifecycle 0203), retrieval index (0202), context manifests (0252)                                                                                                                 | Owner or workspace                                                                                                                                                                                                                                                                                                                                                                                             |
| Files and artifacts              | `media_assets` (0036), chat file intakes (0422), `web_artifacts` (0039), `published_artifacts` (0095), live artifacts (0380)                                                                                                 | Owner or workspace; bytes live in object storage, rows hold the keys                                                                                                                                                                                                                                                                                                                                           |
| Agents and automation            | `scheduled_tasks` (0009), `cloud_agent_runs` (0061), `cloud_code_sessions` (0075), `user_agents` (0370, 0454), background jobs (0208)                                                                                        | Owner or workspace; run children cascade from the run                                                                                                                                                                                                                                                                                                                                                          |
| Connectors and plugins           | `user_connectors` (0048), custom connectors (0052), OAuth broker (0097), GitHub App links in `github_installations` (0017; from 0498 with the GitHub account that made the link), plugin registry (0096), org plugins (0326) | Owner or workspace; workspace policy tables are governance tables                                                                                                                                                                                                                                                                                                                                              |
| Plans, credits and usage         | `subscriptions` (0003), `token_credits`, `credit_transactions` (0004), `managed_usage_requests` (0056, 0517), Free budget ledger (0440, 0463, 0515, 0516)                                                                    | Owner, except the Free budget ledger: platform tables with all `app_rls` privileges revoked (0440:151-163), reached only through `security definer` functions such as `free_usage_reserve`; three of its four tables have no owner column. The plan key is a billing catalog key (0442, renamed to `premium` and `ultra` in 0474); the catalog is in code                                                      |
| Workspace governance             | `organization_admin_policies` (0076), spend limits (0142, 0436), audit destinations (0143), permission grid (0200), SSO and SCIM (0076, 0083, 0084)                                                                          | Workspace permission; 0144 revokes the scoped role's write on six tables, the others are written by the scoped role under a permission policy (0200)                                                                                                                                                                                                                                                           |
| Evidence and compliance          | `security_audit_logs` (0014), `enterprise_audit_events` (0076), `consent_records` (0113), `data_rights_requests` (0114), `legal_holds` (0138), `erasure_tombstones` (0103)                                                   | Append-only or owner-written; `legal_holds` is write-protected as a governance table (0144); see below                                                                                                                                                                                                                                                                                                         |
| Platform cost records            | `provider_cost_events`, `cogs_adjustments` (0127)                                                                                                                                                                            | Summed across tenants by service code on the unscoped handle; from 0519 the scoped role reads and adds only its own `provider_cost_events` rows and never reaches `cogs_adjustments`; kept with the person detached on erasure                                                                                                                                                                                 |
| Council                          | `councils`, `council_agents`, `council_tasks`, `council_messages`, `council_artifacts`, `council_presets` (0507)                                                                                                             | Owner only; all but the presets cascade from the run                                                                                                                                                                                                                                                                                                                                                           |
| Automation inputs                | `event_triggers`, `event_trigger_events` (0210), `background_jobs` (0208), `mcp_background_tasks` (0486)                                                                                                                     | Owner; the scoped role manages its own triggers, only reads trigger events, and may select, insert and update an MCP task row. Which jobs exist and who drains them is in `background-work-and-events.md`                                                                                                                                                                                                      |
| Push and devices                 | `web_push_subscriptions` (0151), `mobile_push_session_lifetimes` (0475), `signaling_sessions` (0354)                                                                                                                         | Owner for the push tables; the scoped role has no access to `signaling_sessions`, whose expired rows the relay sweeps                                                                                                                                                                                                                                                                                          |
| Support                          | `support_tickets` (0024), `support_handoff_sessions` (0089), notes, events, tool runs, feedback and notifications (0477), review items (0481)                                                                                | One ticket at most per conversation, and a ticket's conversation cannot be purged. The scoped role has no access to the 0089, 0477 and 0481 tables: customers and staff reach them only through the support services on the service handle                                                                                                                                                                     |
| Feedback and product improvement | `feedback` (0016; the client's own report id from 0489), `improvement_issues`, `improvement_reports`, `improvement_tasks`, `improvement_fixes`, `improvement_approvals` and eight more (0490)                                | Owner for `feedback` (0054). The thirteen tables of 0490 are company data: the scoped role has no access, and only server code on the service handle reaches them. A person's own words stay in `feedback` or in the support case, and the row in `improvement_reports` goes with them. Awaiting migration, and the engine that fills them is switched off (`docs/specs/product-improvement-engine/README.md`) |
| Developer platform               | `api_keys` (0005), `developer_projects` (0321), `developer_webhook_endpoints`, `developer_webhook_deliveries` (0323), prompts and evaluations (0371)                                                                         | Owner                                                                                                                                                                                                                                                                                                                                                                                                          |
| Staff and platform state         | `staff_roles`, `test_accounts`, `staff_limits`, `staff_limit_usage` (0470), `platform_settings` (0472), `release_events` (0263)                                                                                              | Company data, no customer owner. 0263, 0470 and 0472 revoke every `app_rls` privilege, so only server code on the service handle reaches them: the staff console, the settings registry that the running product reads, and the release audit                                                                                                                                                                  |
| Advertising pilot                | `ad_turn_facts`, `ad_decisions`, `ad_events`, `ad_preferences`, `ad_house_creatives`, `ad_metrics_daily` (0469)                                                                                                              | Owner for the per-person rows, no scoped access to the daily totals; switched off (`docs/decisions/2026-12-08-ads-pilot-built-switched-off.md`)                                                                                                                                                                                                                                                                |
| Product analytics                | `product_analytics_events`, `product_metric_days` (0213)                                                                                                                                                                     | Service handle only: 0213 revokes every `app_rls` privilege; see the retention matrix for the age limit                                                                                                                                                                                                                                                                                                        |
| Migration state                  | `schema_migrations`, `schema_migration_deployments`                                                                                                                                                                          | Runner only                                                                                                                                                                                                                                                                                                                                                                                                    |

### Tenancy and the row level security boundary

Every user-owned table is in `scripts/lib/db-isolation-tables.mjs`, which `check:db-isolation` reads; a
table with a user column but no tenant is declared with its reason in `CROSS_TENANT_TABLES`
(`scripts/check-db-isolation.mjs`). A table sits in one of five classes.

1. **Owner and workspace content** (conversations, projects, memories, artifacts, media, schedules, runs,
   connectors). The policy is `app_row_is_visible(user_id, organization_id)` for reads and
   `app_row_is_writable` for writes (0073, 0110, 0272). Only the owner writes, and only in the active
   workspace scope while an active member; a workspace member holding `content.govern` can read. From
   0492 (awaiting migration) the owner policy of `user_agents` asks for membership too: whoever left a
   workspace no longer reads or changes the agents they built there. One
   exception: a member given the per-member editor grant on a shared project can update
   `user_projects` and insert, update and delete its `project_knowledge_files` (0217).
2. **Child tables** carry no owner column and inherit through their parent, for example `web_messages`
   through `web_conversations` (0037). The council tables (0507: `councils`, `council_agents`,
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
   Reads of legal holds, retention sweeps, eDiscovery exports, audit destinations and encryption keys
   still ask for the owner or admin role until 0502 (awaiting migration). From then on they ask for the
   permission that the route in front of each table checks, so a custom role sees the rows as well.
4. **Evidence tables** refuse update and delete by row trigger for every role except the table owner,
   because a privilege `REVOKE` alone can be undone silently by a later re-grant or by 0037's default
   privileges on a new table (0291): `security_audit_logs` (0043, 0123; from 0520 the owner too,
   outside the two purge functions), the consent ledger (0116) and
   eight further tables (0291).
5. **Cross-tenant platform tables** have a user column but no tenant to scope a read to, and are
   declared with a reason in `CROSS_TENANT_TABLES`. 0037's default privileges leave such a table
   reachable by the scoped role until a migration revokes them, as 0440 does for the Free budget
   ledger, 0519 for `cogs_adjustments` and 0521 for the tables only the service uses. The tables still
   open that way are listed in `OPEN_TO_CUSTOMER_ROLE` (`apps/web/scripts/rls-probe.mjs`), and
   `pnpm db:rls-probe` fails for any other table or view. `provider_cost_events` is written by scoped requests too
   (free dictation, live voice), so 0519 gives it row level security for the account's own rows instead.

A new table must enable row level security with a policy, or carry a registry reason
(`check:migration-table-privileges`); the chain does not guarantee this for every older table. `pnpm db:rls-probe` checks only its fixed
`RLS_TABLES` list (`apps/web/scripts/rls-probe.mjs:58`), which excludes the cost tables, so for any
other table a grants and policy query against the target database answers it. The unscoped owner handle bypasses policies and is the reason `check:rls-boundary`
exists. Unset scope fails closed: both accessors return null, so an unbound request sees nothing.

### Retention and erasure

Five mechanisms, all driven from code and listed per store in the retention matrix.

| Mechanism               | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Owner                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Soft delete, then purge | Conversations, messages, artifacts, projects, knowledge files and media keep a tombstone for 30 days (0239 adds the purge indexes). A deleted project keeps its row for good, because other devices learn of the deletion from it; on `main` its text is cleared after the same period (`clearDeletedProjects`, `/api/cron/purge-deleted-media`)                                                                                                                              | `apps/web/lib/resources/deletion-policies.ts`; cron `/api/cron/purge-soft-deleted-resources`                                                                                                         |
| Account erasure         | A request schedules deletion 24 hours ahead and the user can sign in and cancel from Settings inside that window (`apps/web/lib/server/account-deletion-cancellation.ts`); then the daily cron erases and writes a tombstone (0103). On `main`, a project or agent shared with a workspace first moves to an owner, an administrator or the member who joined first (`shared-content-handover.ts`, 0493). It is erased with its creator only when nobody else is active there | `apps/web/app/api/user/delete-account/route.ts`, `apps/web/lib/server/account-erasure.ts`                                                                                                            |
| Workspace erasure       | A 14-day cooling period (0162), then the cron erases the workspace; audit events are retained after it (0167). On `main`, a workspace whose plan was bought after the request is kept and its schedule removed (`endSeatBilling`)                                                                                                                                                                                                                                             | `apps/web/lib/server/organization-deletion.ts`, `apps/web/lib/server/organization-erasure.ts`                                                                                                        |
| Age limits              | Some records age out on their own: usage events, credit transactions and settlement jobs, security audit logs, signaling sessions                                                                                                                                                                                                                                                                                                                                             | `apps/web/lib/billing/financial-record-retention.ts`, `apps/web/lib/server/security-log-retention.ts`; signaling sessions by the expiry sweep in `services/signaling-server/src/expired-pairings.ts` |
| Workspace retention     | Opt-in per workspace (0138), suspended by `legal_holds` for a whole workspace or one member; a sweep fails closed when holds cannot be read                                                                                                                                                                                                                                                                                                                                   | `apps/web/lib/services/retention-service.ts`; crons `enforce-workspace-retention`, `enforce-domain-retention`                                                                                        |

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

## Transactions and consistency

There is one primary database and no read replica in the adapter, so a read sees every write committed
before it. No request, job or service asks for a stricter isolation level (one maintenance script does,
`apps/web/scripts/lib/project-knowledge-key-normalization.ts`), so Postgres runs at its default, read
committed: two statements in one transaction can see different data if another request commits between
them. Where that would be wrong, the code takes a lock or lets a constraint decide.

| Need                                          | Rule                                                                                                                                                                                                                    | Example                                                                                                                                                |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| One statement                                 | It is already atomic: every query on a scoped handle is its own transaction                                                                                                                                             | `packages/platform/data-layer/src/adapters/neon.ts`                                                                                                    |
| Several statements that must succeed together | One `db.transaction(async (tx) => ...)`, and every statement inside uses `tx`. Never open a second one inside it: it throws                                                                                             | `apps/web/lib/services/organization-invitation-service.ts`                                                                                             |
| A limit for one person or workspace           | Take a transaction-level advisory lock on that subject, then count, then write. The lock ends with the transaction. Take several locks in the same order everywhere                                                     | `lockScheduleAllowance` in `apps/web/lib/services/schedule-service.ts`, `lockCreditPurchases` in `apps/web/lib/services/credit-purchase-service.ts`    |
| Many workers taking work from one table       | Select with `for update skip locked`, mark the rows as taken in the same statement and give them a lease, so a dead worker's rows come back                                                                             | `claimJobs` in `apps/web/lib/jobs/job-service.ts`, the due-task claim in `apps/web/lib/services/schedule-service.ts`                                   |
| The same request arriving twice               | A unique key and `on conflict`. Reading first and inserting second is a race, not a guard                                                                                                                               | `apps/web/lib/server/idempotency.ts`; the tables are listed in `packages/contracts/types/src/idempotency-contract.json`                                |
| Money                                         | A turn's hold and its settlement are SQL functions, never SQL written at the call site. The hold is placed first, the work runs, and the hold is settled or released; both steps are keyed, so a repeat changes nothing | `reserve_managed_usage_request_with_limits_microusd` and `finalize_managed_usage_request_microusd` (from 0182); the flow is in `chat-turn-pipeline.md` |
| A change that also touches a vendor           | A transaction cannot cover a payment provider or an object store. Write the intent, call the vendor outside the transaction, record the result, and let a job reconcile                                                 | `apps/web/app/api/cron/reconcile-credits/route.ts`, `apps/web/app/api/cron/recover-reservations/route.ts`                                              |

When you write new code, two habits follow from this. Do not hold a transaction open while waiting for a
network call: it keeps a pooled connection and its locks. And do not send a message, start a job or call a
vendor inside a transaction that can still roll back; enqueue a row in `background_jobs` in the same
transaction instead, because it disappears with the rollback.

Conversation sync is the one place where devices see data later than the server does. A device pulls
rows whose `server_version` is above its cursor (0038), so two devices agree once each has pulled; the
conflict rules are in `knowledge-base/40-systems/sync-and-continuity.md`.

## Schema changes

The chain in `apps/web/db/neon/` is append-only and checksummed. `scripts/lib/neon-migrations.mjs`
records each applied file with its SHA-256 checksum in `public.schema_migrations` and takes a
Postgres advisory lock while applying, so two runners cannot interleave. Each file runs in one
transaction, except three old ones that commit in stages (`STAGED_COMMIT_BASELINE`, which may only
shrink). The other exception is a file marked `-- non-transactional: <why>`, which may only drop and
build indexes `CONCURRENTLY`, so a large table keeps taking writes (0491 is the pattern); if one fails,
it is not recorded and the next run starts it over. A change is the next
numbered file, never an edit to an applied one, not even to a comment. A correction to the prose
inside an applied migration is recorded in `apps/web/db/neon/CORRECTIONS.md` instead.

Production apply requires `--confirm-production` (`pnpm db:migrate -- apply --target production
--confirm-production`), and an agent never runs it unless the owner asks in the current request
(`AGENTS.md` section 6). Which migrations a target has applied is answered only by
`pnpm db:migrate -- status` against that target. `scripts/config/production-migrations-applied.json`
is a recorded watermark that the guards read; it is a record, not a measurement, and has been
behind production before. Compare its `appliedThrough` with the newest file in `apps/web/db/neon/` to
see what is waiting. Today those are 0487 and every later file.
They are applied before the code on `main` is promoted; what breaks when they are missing is in
`docs/runbooks/release-rollback.md`, "Deploying by hand: migrations first". Four of them build an index on a
table that is in use, and writes to it wait until that migration ends: 0488 on `credit_transactions`, 0489 on
`feedback`, 0490 on `provider_cost_events` and 0495 on `cloud_agent_runs`. 0505 repairs checks that refuse every
new row in `organization_encryption_keys` (0220) and `account_security_credentials` (0338), so until it is applied
no workspace key and no passkey for Advanced Account Security can be saved.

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
| Every table has exactly one owning domain                                                  | `pnpm check:domain-ownership`                                            |
| Every table with a deduplication key keeps it unique and enforced                          | `pnpm check:idempotency`                                                 |
| A managed usage lease renews and expires correctly on a real database                      | `pnpm db:lease-probe` (runs against a database, not in the chain)        |
| Cross-tenant reads fail on a real database                                                 | `pnpm db:rls-probe` (runs against a database, not in the chain)          |
| The chain ends with the generated legal hold function for project content                  | `pnpm db:hold-probe` (runs against a database, not in the chain)         |

The `check:*` guards read source text, not a database. `pnpm db:rls-probe` is the runtime check,
and a new table needs its policy and its erasure and export classification in the same change. The CI
job in `.github/workflows/ci.yml` that applies the migrations twice to an empty Postgres runs all three probes. Service tests
mock the adapter, so they prove neither a policy nor a lock; `apps/web/db/neon/verify/README.md` gives
the recipe for testing SQL against a real Postgres.

## Known gaps

- `DATA-LAYER-RUNTIME-ENV-NODE-ENV-01`: `NODE_ENV=production` counts as a deployed runtime, so a
  compiled build started locally with the web env file can attach to a remote database without the
  explicit override.
- `DATA-LAYER-PER-QUERY-TRANSACTION-01`: every scoped query opens its own transaction, so a route
  with several reads pays four statements per read.
- `DESKTOP-SCHEMA-OUTSIDE-MIGRATION-CHAIN-01`: the desktop's local store creates tables outside its
  own numbered chain (a desktop concern, listed here because the rule is the same).

## Not verified here

This page was written from source on 2026-12-05. On 2026-12-26 the entity model's counts, the domain
register, the families added since 0463, "Transactions and consistency" and the known gaps were read
against the code; in the retention and policy sections only what 0487 to 0506 and their code change was read. It does not state how many migrations any environment
has applied (ask `scripts/config/production-migrations-applied.json` for the record and
`pnpm db:migrate -- status` for the truth), it did not run `pnpm db:rls-probe`, and the entity model is read from migration text, not
from a live schema, so a table later dropped or altered by an unread file can differ. The scoped role's reach to
`provider_cost_events` and `cogs_adjustments` is checked by `pnpm db:rls-probe`.
