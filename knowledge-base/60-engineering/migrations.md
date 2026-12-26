---
id: "ENG-migrations"
type: "engineering"
title: "Database migrations"
basis: "code inspection and project documents"
second_reader: "not challenged"
last_reviewed: "2026-12-26"
revision: "a331aff2e6"
---
# Database migrations

Web database changes are numbered SQL files in apps/web/db/neon, applied by scripts/neon-migrate.mjs. Each file is checksummed (SHA-256) into a ledger table; an edited applied file is drift and blocks deploys. Guards check naming, destructive statements, expand/contract, transactions, grants and down files. CI applies to empty databases and staging; production is applied by hand with --confirm-production, and the deploy workflow only verifies.

## Purpose

The Web app (surface:web) keeps its Postgres schema on Neon. Every schema change is a numbered SQL file in `apps/web/db/neon/`. This page says how to write one, check it, apply it, and what is different in production. Desktop (Electron) loads the hosted web app, so it shares this database; the other apps reach it only through web APIs. [code] (AGENTS.md section 5; scripts/lib/neon-migrations.mjs:8)

Implementation status: the runner, guards, CI steps and workflows exist and are wired [code]. Verification status: no document in the repo records a run by me; I ran nothing. Recorded production state is `appliedThrough: 463` dated 2026-12-05 [code] (scripts/config/production-migrations-applied.json:3). The newest file is `0463_free_usage_hold_cap_and_account_share.sql` [code] (directory listing).

## Procedure

**Write a migration**
1. Take the next number. Files must be named `NNNN_lower_snake_case.sql` and numbers must be contiguous from 0001 with no gaps; the loader throws otherwise. [code] (scripts/lib/neon-migrations.mjs:13, 62-70)
2. Do not add `BEGIN`/`COMMIT` yourself unless one block wraps the whole file. The runner wraps each file in one transaction with `lock_timeout 10s` and `statement_timeout 120s`, and writes the ledger row before the file, so your `COMMIT` commits both. [code] (neon-migrations.mjs, `applyInTransaction`; scripts/check-neon-migrations.mjs:537-575)
3. Make the change in two steps (expand, then contract). The guard refuses a column rename, a table rename, `ADD COLUMN ... NOT NULL` with no default on an existing table, and adding and dropping columns on one table in one file. [code] (check-neon-migrations.mjs:~385-440)
4. If the file drops, truncates, deletes rows, retypes a column, sets NOT NULL on an existing table, or drops a policy/constraint/function/index it does not re-create, add a comment line `-- destructive: <why>`. A marker on a file that is not destructive is also an error. [code] (check-neon-migrations.mjs:~296-345)
5. Do not use `GRANT ... ON ALL TABLES IN SCHEMA public`; only 0037 may. Grant table by table. [code] (check-neon-migrations.mjs:~440-455)
6. New tables start with full rights for role `app_rls` (0037 default privileges). The privileges guard requires each new table above the applied watermark to name every privilege `app_rls` ends up with, and to have row-level security plus a policy, or a reason in `scripts/config/migration-table-privileges.json`. [code] (scripts/check-migration-table-privileges.mjs:1-45)
7. From 0097 on, add `down/<same name>.down.sql`: begin/commit, undo every object the up file touches, and end with `delete from public.schema_migrations where filename = '<up file>'`. [code] (apps/web/db/neon/down/README.md; check-neon-migrations.mjs:12, 140-215)
8. If web code reads the new table or column, or calls a new function (with or without the `public.` prefix), the dependency guard fails until `scripts/config/migration-dependency-allowlist.json` names the file and migration number. [code] (docs/runbooks/release-rollback.md:43-46; scripts/check-migration-dependencies.mjs)

**Check:** run `pnpm check:neon-migrations`, `pnpm check:migration-dependencies`, `pnpm check:migration-table-privileges`, then `pnpm db:migrate -- inventory`.

**Apply locally:** export `AGI_DATABASE_URL` (or `DATABASE_URL` or `NEON_DATABASE_URL`) for a local database, then `pnpm db:migrate -- apply`. A localhost host infers target `local`. [code] (scripts/neon-migrate.mjs:86-120)

**Apply to production (by hand):** build the candidate without promoting it (R-03), take no backup or rehearsal branch (D-2026-12-03-02), export the production address as `AGI_DATABASE_URL`, read the host that `pnpm db:migrate -- status` names, run `pnpm db:migrate -- apply --target production --confirm-production`, record the new number in `scripts/config/production-migrations-applied.json`, then probe and promote the code, and run `record`. [requirement] (docs/runbooks/release-rollback.md:30-48; docs/decisions/2026-11-28-recorded-founder-instructions.md R-03)

**Fix a mistake in an applied file:** never edit it. Add a new migration. Prose corrections go in `apps/web/db/neon/CORRECTIONS.md`. [requirement] (CORRECTIONS.md:1-12)

## Commands

| Command | What it does | Source |
|---|---|---|
| `pnpm db:migrate -- inventory` | Counts files and prints first and latest. No database needed. | [code] (scripts/neon-migrate.mjs:196-207) |
| `pnpm db:migrate -- status` (default) | Prints applied, pending, drift counts. Read only. `--json` available. | [code] (neon-migrate.mjs:241) |
| `pnpm db:migrate -- apply --target T` | Takes a session advisory lock, creates the ledger if missing, refuses on drift, applies each pending file in its own transaction and inserts its ledger row in that transaction, before the file. For production it refuses a database that is not at the recorded watermark, unless `--record-differs` says that production was restored or an apply was not written down. | [code] (neon-migrations.mjs, `applyMigrations`; neon-migrate.mjs, `assertAtRecordedProduction`) |
| `pnpm db:migrate -- verify` | Fails on drift or any pending migration. No writes to the ledger. | [code] (neon-migrations.mjs:314-324) |
| `pnpm db:migrate -- record --surface web\|gateway --commit SHA --target T` | Runs verify, then upserts a row in `schema_migration_deployments` (head file, checksum, applied count, ledger digest). | [code] (neon-migrations.mjs:372-417) |
| `pnpm db:migrate -- deployments` | Lists recent deployment records (default limit 20). | [code] (neon-migrations.mjs:18; neon-migrate.mjs:260) |
| `pnpm db:migrate -- baseline --through N --reason --evidence --target branch\|production --confirm-baseline` | Marks files 1..N as applied without running them, only if the ledger is empty and every table those files create exists. | [code] (neon-migrations.mjs:259-312) |

Targets in the code are `local, ci, branch, staging, production`. `apply` and `baseline` swap a Neon `-pooler` host for the direct host, because a pooled connection cannot hold the advisory lock. [code] (neon-migrations.mjs:16; neon-migrate.mjs:31, 86-100)

Guards (root package.json): `check:neon-migrations` (also runs the runner's unit tests), `check:migration-dependencies`, `check:migration-table-privileges`, `test:db-migrate`. `check:neon-migrations` and the other two are inside `check:llm-operability`. [code] (package.json:201, 206, 209, 359-360, 397)

CI: the database job runs `test:db-migrate`, then `apply --target ci` twice (second run proves a re-run does nothing), then `verify`, then RLS and lease probes. [code] (.github/workflows/ci.yml:205-211)

## Rules and traps

- **The checksum chain.** Each file's SHA-256 is stored in `public.schema_migrations` (sequence, filename, checksum, mode apply or baseline). Drift means a changed filename, a changed checksum, an unknown ledger row, or a gap before an applied one. Any drift makes `apply`, `verify` and `record` throw. [code] (neon-migrations.mjs:74-115, 160-164)
- **A comment edit changes the checksum.** On 2026-08-24 a comment-only edit to 0087 blocked a deploy with nine migrations queued; the file was restored. [requirement] (apps/web/db/neon/CORRECTIONS.md)
- **Second checksum list.** `scripts/config/applied-migration-checksums.json` records the checksum of every file up to the applied watermark, so the dependency guard reports `changed after it was applied` before any database is touched. [code] (check-migration-dependencies.mjs:95-110)
- **Frozen waivers.** `UNMARKED_DESTRUCTIVE_BASELINE` (34 old files) and `STAGED_COMMIT_BASELINE` (0182, 0243, 0281) may shrink, never grow. [code] (check-neon-migrations.mjs:~300, 522-535)
- **Production is never migrated by the deploy workflow.** It runs `verify` before building and `record --target production --confirm-production` after deploy. A pending migration therefore blocks the deploy. [code] (.github/workflows/deploy-production.yml:329, 511-512; docs/runbooks/release-rollback.md:32-35)
- **Staging is migrated by workflow:** `apply --target staging` against the persistent staging database, so a migration meets real rows before production. [code] (.github/workflows/deploy-staging.yml:145)
- **Production needs `--confirm-production`;** `--target local` refuses a non-local host, and `staging` and `production` refuse a host on this computer unless `--tunnel` says the address is forwarded; `live.sh migrate` passes it, and `--record-differs`; baseline is only for branch or production. [code] (neon-migrate.mjs, `assertMutationTarget`)
- **The database is named.** `status`, `apply`, `verify`, `record`, `deployments` and `baseline` print the host and database they connect to, never the login. In CI they print neither, because its logs are public. [code] (neon-migrate.mjs, `databaseLabel`)
- **Applied and recorded together, or neither.** The ledger row goes in before the file inside the runner's transaction, so the file's own `COMMIT`, or the runner's, commits both; an error or a lost connection rolls both back. The three files in `STAGED_COMMIT_BASELINE` commit part way, so they are recorded after their last statement; only there, and in a `-- non-transactional:` file, which can be run again, can a file be applied and not recorded. Files already applied in the same run stay applied: run `status` after a failure. [code] (neon-migrations.mjs, `applyInTransaction`)
- **Down files restore the schema, never the rows.** Older than 0097 there is no reversal; undoing means a restore. The app does not run down files; the README describes the manual procedure. [code] (down/README.md; check-neon-migrations.mjs:12)
- **Non-transactional statements** (`CREATE INDEX CONCURRENTLY`, `VACUUM`, `ALTER TYPE ... ADD VALUE`) cannot sit in the runner's transaction. An up file marked `-- non-transactional: <why>` runs its statements one by one outside a transaction, and the loader refuses anything in it but `DROP INDEX CONCURRENTLY IF EXISTS` followed by `CREATE INDEX CONCURRENTLY`, so a failed run can be repeated. Use it for an index on a large table; 0489 is the pattern. Down files may declare the marker for any such statement. [code] (scripts/lib/neon-migrations.mjs, `concurrentStatements`)
- **Test against real Postgres.** Unit tests mock the adapter; `apps/web/db/neon/verify/README.md` gives a Docker recipe that applies each file in its own transaction, as the runner does. [requirement]
- **Recovery:** Neon point-in-time branch is the restore mechanism, no scheduled `pg_dump`. On Neon Free it reaches back 6 hours, and at most 1 GB of changes. After a restore, run `status` on the restored branch; a recovery point older than the newest migration shows a gap, and you decide whether to apply forward; on production itself that needs `--record-differs`. [requirement] (docs/runbooks/database-backup-restore.md:7, 97-102)
- **Policy:** do not add `middleware.ts`-style shortcuts; `apps/web/db/neon` is append-only and checksummed; production apply needs `--confirm-production`. [requirement] (AGENTS.md section 5)

## Where the canonical document is

| Question | Owner |
|---|---|
| Rules in short | AGENTS.md sections 5 and 12 (`pnpm db:migrate -- status`, `apply --target <env>`) |
| What the runner does | `scripts/neon-migrate.mjs` and `scripts/lib/neon-migrations.mjs` (code beats prose) |
| Static rules for new files | `scripts/check-neon-migrations.mjs` |
| Reversal files | `apps/web/db/neon/down/README.md` |
| Corrections to applied files | `apps/web/db/neon/CORRECTIONS.md` |
| Real Postgres test recipe | `apps/web/db/neon/verify/README.md` |
| Manual production deploy order | `docs/runbooks/release-rollback.md` ("Deploying by hand: migrations first") |
| Workflows | `docs/development/ci-and-deploys.md`, `.github/workflows/deploy-production.yml`, `deploy-staging.yml`, `ci.yml` |
| Backup and restore | `docs/runbooks/database-backup-restore.md` |
| Production watermark | `scripts/config/production-migrations-applied.json` |

Related knowledge pages: [unknown] I have no list of page ids; none cited.

## Gaps in the documents

- No document states who may run a production apply. The runbook reads the address with `neonctl connection-string` into the environment. [requirement] (docs/runbooks/release-rollback.md)
- The watermark file records that production is at 463 (a read-only status on 2026-12-05 showed 463 applied, 0 pending, 0 drift, recorded by commit 9b3dd9d8b0), but no document records who ran the apply, its timing or the backup branch used. [unknown] (docs/architecture/release-architecture.md, Current state)
- Whether the watermark file is updated by a script or by hand is only described as a manual step. [requirement] (release-rollback.md:39-40)

## Key facts

| Fact | Basis | Source |
|---|---|---|
| Migrations are plain SQL files in apps/web/db/neon named NNNN_lower_snake_case.sql, contiguous from 0001; the newest is 0463_free_usage_hold_cap_and_account_share.sql. | read in the code | `scripts/lib/neon-migrations.mjs:13,62-70`; `apps/web/db/neon directory listing` |
| The runner is pnpm db:migrate, which runs scripts/neon-migrate.mjs; commands are inventory, status, apply, verify, baseline, record, deployments. | read in the code | `package.json:206`; `scripts/neon-migrate.mjs:20-28` |
| Each migration's SHA-256 checksum is stored in public.schema_migrations; any mismatch, renamed file, unknown row or gap is drift and stops apply, verify and record. | read in the code | `scripts/lib/neon-migrations.mjs:74-115,160-164` |
| Each pending file runs in its own transaction with lock_timeout 10s and statement_timeout 120s, and its ledger row is inserted first in that same transaction, so a file with its own BEGIN and COMMIT is recorded with its change. | tested on Postgres 16, 2026-12-26 | `scripts/lib/neon-migrations.mjs` (`applyInTransaction`); `scripts/neon-migrate.test.mjs` |
| apply and baseline hold a session advisory lock and rewrite a Neon -pooler host to the direct host. | read in the code | `scripts/lib/neon-migrations.mjs:145-158`; `scripts/neon-migrate.mjs:86-100` |
| Mutating commands need --target (or AGI_MIGRATION_TARGET); production needs --confirm-production; local refuses a non-local host; staging and production refuse a host on this computer without --tunnel. | read in the code | `scripts/neon-migrate.mjs` (`assertMutationTarget`) |
| Connection string precedence is AGI_DATABASE_URL, DATABASE_URL, NEON_DATABASE_URL; the runner prints its host and database name outside CI, never the login. | read in the code | `scripts/neon-migrate.mjs` (`migrationConnectionString`, `databaseLabel`) |
| Valid targets are local, ci, branch, staging, production; the help and error text are built from that list. | read in the code | `scripts/lib/neon-migrations.mjs` (`MIGRATION_TARGETS`); `scripts/neon-migrate.mjs` |
| The production deploy workflow only runs verify before the build and record after deploy; it never applies a migration to production. | read in the code | `.github/workflows/deploy-production.yml:329,511-512`; `docs/runbooks/release-rollback.md:32-35` |
| Staging applies pending migrations automatically against a persistent staging database before deploy. | read in the code | `.github/workflows/deploy-staging.yml:145` |
| CI applies the chain to an empty database twice (idempotence), then verifies and runs RLS and lease probes. | read in the code | `.github/workflows/ci.yml:205-211` |
| Recorded production watermark is appliedThrough 463, recorded 2026-12-05 at commit 62483efb1b. | read in the code | `scripts/config/production-migrations-applied.json:3-5` |
| A destructive statement needs a '-- destructive: <why>' comment; 34 older files are frozen in UNMARKED_DESTRUCTIVE_BASELINE. | read in the code | `scripts/check-neon-migrations.mjs:~296-345` (not found) |
| Expand/contract is enforced: column or table rename, NOT NULL without default on an existing table, and add+drop column on one table in one file are errors. | read in the code | `scripts/check-neon-migrations.mjs:~385-440` (not found) |
| Files from 0097 on require a down file that begins with BEGIN, ends with COMMIT, undoes every object, and deletes its ledger row; 329 down files exist. | read in the code | `scripts/check-neon-migrations.mjs:12,140-215`; `apps/web/db/neon/down/README.md` |
| Only 0182, 0243 and 0281 may commit in stages; all other files must be one atomic block or have no transaction control. | read in the code | `scripts/check-neon-migrations.mjs:522-575` |
| GRANT ... ON ALL TABLES IN SCHEMA public is forbidden except in 0037; new tables must name every app_rls privilege and have RLS plus a policy. | read in the code | `scripts/check-neon-migrations.mjs:~440-455` (not found); `scripts/check-migration-table-privileges.mjs:1-45` |
| A second checksum list, applied-migration-checksums.json, lets check:migration-dependencies fail an edited applied file without a database. | read in the code | `scripts/check-migration-dependencies.mjs:95-110` |
| Web code that reads a table or column, or calls a function, from an unapplied migration needs an entry in migration-dependency-allowlist.json. | read in the code | `docs/runbooks/release-rollback.md:43-46`; `scripts/config/migration-dependency-allowlist.json` |
| Editing 0087 by comment only in 2026-08 caused drift that blocked a deploy; corrections to applied files go in CORRECTIONS.md. | stated requirement | `apps/web/db/neon/CORRECTIONS.md` |
| record writes public.schema_migration_deployments, unique per (surface, target, commit_sha), surfaces web and gateway. | read in the code | `scripts/lib/neon-migrations.mjs:335-353,372-417` |
| baseline needs an empty ledger, --through N, --reason, --evidence, --confirm-baseline, and every table those files create must already exist. | read in the code | `scripts/lib/neon-migrations.mjs:259-275`; `scripts/neon-migrate.mjs:223-233` |
| Restore uses Neon point-in-time branches; there is no scheduled pg_dump; after restoring, run migrate status to see gaps. | stated requirement | `docs/runbooks/database-backup-restore.md:7,97-102` |
| Manual production deploy order (R-03): build the candidate without promoting, apply (no backup branch, D-2026-12-03-02) with --confirm-production, update the watermark file, then probe and promote. | stated requirement | `docs/runbooks/release-rollback.md:30-48` |
| A rollback of code does not undo a migration. | stated requirement | `docs/runbooks/release-rollback.md:47-48,108` |
| Real execution of any migration command by this author: none; no run is recorded in the repo for this page. | unknown | `read-only task` (not found) |

## Open questions

- Who is allowed to run a production apply? Not stated in the repo.
- Is production-migrations-applied.json updated by a script or by hand after each apply? The runbook only says to record it.
- Do non-web surfaces (gateway) have their own migrations? DEPLOYMENT_SURFACES lists gateway, but I found no separate chain.
- I ran nothing, so no command here is verified by execution.

## Project documents found out of date

None known.
