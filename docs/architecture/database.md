# Database

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-04

How the Managed Cloud database is reached, scoped and changed. It covers the server Postgres that
`apps/web` owns. The desktop's on-device store is described in `desktop-local-runtime.md`; which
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

This page was written from source. It does not state how many migrations any environment has
applied, and it did not run `pnpm db:rls-probe`.
