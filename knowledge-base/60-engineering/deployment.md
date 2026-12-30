---
id: "ENG-deployment"
type: "engineering"
title: "Deployment"
basis: "code inspection and project documents"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "a331aff2e6"
corrected_on: "2026-12-26"
---
# Deployment

The web app is a Next.js project on Vercel. Today it is deployed by hand with the pinned Vercel CLI, when the founder asks; the automatic production, staging and signaling workflows exist but are switched off in GitHub (read 2026-12-26). The candidate is built first, pending migrations are applied by hand next (`scripts/config/production-migrations-applied.json` records how far production is), then the code is promoted; the workflow only verifies the schema. Rollback moves code only, never the database. `main` merges through GitHub's merge queue. No relay deployment is recorded as live, and Remote Control is marked as coming soon. Clients ship by tag; the CLI's 0.0.1 is the only published release and 0.0.11 is next.

## Purpose

This page says how the AGI Workforce web app (surface:web) and its services reach production, who does it, which environments exist, in what order migrations and code go out, and what an agent must never do without the owner.

Key idea: there are two things to keep apart.

- **Implementation status** (is the code there): full workflows for staging, production, rollback and signaling exist in `.github/workflows/`.
- **Operating status** (what is switched on): `Deploy Production Surfaces`, `Deploy Staging Web` and `Deploy Signaling Server` are disabled by hand in GitHub (read 2026-12-26), so production web is deployed by hand and nothing deploys on a merge. The state can change: read `gh workflow list --all` before relying on it. [requirement] (docs/development/ci-and-deploys.md, Current state)
- **What is live** (which commit production serves): `main` is not production. On 2026-12-26 production served the merge of PR 732 of 2026-12-21; PR 735 and every later one were on `main` only, and migrations 0487 and later were not applied. Read `GET /api/version` for the commit; it reported no migration state that day, which fits the paused database below. [executed] (production's public address, 2026-12-26)

**After 2027-01-01.** This page describes hosting as it runs today. By 2027-01-01 the full stack is to move to the Mac Studio (D-2026-12-25-02, docs/decisions/2026-12-25-zero-infrastructure-cost.md); Vercel and Neon stay configured as the way back. This is decided and prepared, not done: nothing there has run on a Mac yet. The set-up is in docs/MAC_STUDIO_SETUP.md, updates in docs/runbooks/self-host.md, restore in docs/runbooks/database-backup-restore.md. A release there is one command, `bash infrastructure/self-host/live.sh update <commit>`, after `live.sh migrate <commit>` when the version brings migrations.

**Until then the database is paused.** The hosted production database is recorded as paused until about 2027-01-01 (docs/work/mac-studio-first-run.md), so no migration can be applied to it and parts of the product that need an account cannot be expected to work before that date. Whether a signed-in person can use production in the meantime was not tested. [requirement]

## Procedure

### A. What production does today (manual path)

1. Code is on `main` and CI is green for that exact commit. The required workflows are `CI`, `CodeQL analysis`, `Priority Level 1 tests`, `Security scanning`; the list is owned by `scripts/config/deploy-gates.json` (releaseReadiness.workflows). [code] (scripts/config/deploy-gates.json)
2. The candidate is built and uploaded without promotion first (a production build, then a prebuilt upload that skips the production domain; the exact commands are in `docs/architecture/release-architecture.md` and `.github/workflows/deploy-production.yml`), so no migration is applied for code that does not build. [requirement] (R-03 in docs/decisions/2026-11-28-recorded-founder-instructions.md); [code] (.github/workflows/deploy-production.yml)
2b. The owner (or an agent the owner told, in that message) exports the production address as `AGI_DATABASE_URL`, reads the host that `pnpm db:migrate -- status` names, and applies pending migrations, with no backup or rehearsal branch (D-2026-12-03-02 replaced that step of R-03 and D-2026-12-02-17): `pnpm db:migrate -- apply --target production --confirm-production`. The runner refuses a database that is not at the number in `scripts/config/production-migrations-applied.json`; `--record-differs` is only for production restored to an earlier moment or migrated without writing it down. [code] (scripts/neon-migrate.mjs, `assertAtRecordedProduction`). Then records the applied-through number in that file. [requirement] (docs/runbooks/release-rollback.md)
3. Only then probe the candidate and promote it (`vercel promote <url> --yes`), using the pinned Vercel CLI from a clean worktree. [requirement] (docs/architecture/release-architecture.md section 12); [code] (.github/workflows/deploy-production.yml)
4. Check `api:GET /api/version`, which reports the commit and migration state served. [code] (apps/web/app/api/version/route.ts:1-14)
4b. Record the deployment with `pnpm db:migrate -- record --surface web --commit <sha> --target production --confirm-production`, or `/admin/releases` shows a mismatch. [requirement] (docs/runbooks/release-rollback.md)

What production has applied is recorded in one place, `appliedThrough` in scripts/config/production-migrations-applied.json: 486, recorded 2026-12-21, on the day this page was corrected. [code] The next deploy brings 0487 and later, applied in one run before the code is promoted; 0488, 0489 and 0490 break the most without it; what breaks otherwise is in docs/runbooks/release-rollback.md, "Deploying by hand: migrations first". [requirement]

### B. What the disabled workflow does when enabled

`deploy-staging.yml` and `deploy-production.yml` both trigger on a completed `CI` run (`workflow_run`). Production only accepts a run that succeeded, was a push, on `main`, from this repository. [code] (.github/workflows/deploy-production.yml)

Order:

1. Staging first: applies pending migrations to the persistent staging database (`pnpm db:migrate -- apply --target staging`), deploys a preview-environment build, verifies it, records a `staging-web` commit status. [code] (.github/workflows/deploy-staging.yml)
2. Production `scope` job picks affected surfaces. `staging-gate` waits (up to 25 min per doc) for the staging verdict on the same commit. `release-gate` requires green scanning and a verified signaling relay. [code] (.github/workflows/deploy-production.yml)
3. `deploy-web` (environment `production-web`): check Vercel contract, reconcile env, run `pnpm db:migrate -- verify` (no mutation), pull settings, record the serving deployment, build, deploy prebuilt artifact, canary on its own URL, promote to the production domains, verify the serving path, run `pnpm db:migrate -- record --surface web`. [code] (.github/workflows/deploy-production.yml)
4. If a step fails after deploy, a step runs `vercel rollback` to the previously serving deployment. [code] (.github/workflows/deploy-production.yml)
5. `deploy-sandbox` deploys the separate artifact-sandbox origin and checks its isolation headers. [code] (.github/workflows/deploy-production.yml)
6. A daily `production-drift` job (07:00 UTC) fails if production does not serve `main` HEAD. [code] (.github/workflows/deploy-production.yml)

The workflow never applies a production migration. It only verifies the ledger and records state. [requirement] (docs/runbooks/release-rollback.md); [code] (.github/workflows/deploy-production.yml runs `verify` and `record`, never `apply`)

### C. Signaling server (services/signaling-server)

`Deploy Signaling Server` was switched off by hand when read on 2026-12-26, so nothing below happens until it is enabled again. When it is on: after a green push CI on `main` it tests and builds a container image, then the `deploy-railway` job (environment `production-railway`) deploys to Railway from the service's Dockerfile builder (`.github/workflows/deploy-signaling-server.yml`), but only when the repository variable `RAILWAY_PUBLIC_URL` is non-empty. That variable did not exist on 2026-12-05 and the runs before then skipped Railway, so no Railway deployment came from it; environment-level variables were not read. The Fly.io job (`deploy-fly`) runs only on manual `workflow_dispatch` with `deploy_target` fly or both. [code] (.github/workflows/deploy-signaling-server.yml). The web release gate requires a verified relay (`production-relay` context from the Fly job). [code] (scripts/config/deploy-gates.json releaseReadiness.relay)

### D. Background workers

No separate worker deployable. Every scheduled job is a cron route in the one Next.js service, scheduled in `vercel.json` `crons`. Each is registered in `apps/web/app/api/cron/deployable-components.json`, and a test in CI fails on an unregistered route. [code] (vercel.json), [requirement] (docs/architecture/background-work-and-events.md)

### E. Client apps

Released by tag, independently of web, and cannot be rolled back (only a new version). Tags: CLI `v-cli-*`, public Desktop (Electron) `v-cloud-desktop-*`, retained Tauri `v-desktop-*` (workflow disabled), mobile `v-mobile-*`, VS Code `v-vscode-*`, Chrome `v-ext-*`. [requirement] (docs/architecture/release-architecture.md, section 1). Workflow files exist for each. [code] (.github/workflows/release-*.yml)

### F. Merge queue, agent-context indexes and the remote runner

`main` merges through GitHub's merge queue: `ci.yml` runs on the queue's `merge_group` branch, only `push` runs on `main` count as baselines or deploy triggers, and docs-only pull requests (which start no `CI` run) merge through the break-glass window. [requirement] (docs/development/ci-and-deploys.md, Merge queue); [code] (.github/workflows/ci.yml; ruleset `main-protection` has a `merge_queue` rule, read with `gh api` on 2026-12-26). The ruleset also asks for a pull request with its review threads resolved and the check `CI complete`.
Decision E39: docs/agent-context/generated/ (not found) is gitignored and rendered on demand, so no deploy or merge needs a regenerated copy. [requirement] (docs/decisions/2026-12-04-engineering-decisions.md)
`pnpm remote:verify` and `scripts/dev/remote-job.sh` run Linux CI lanes or one heavy command in E2B sandboxes; they mirror CI and gate nothing. [requirement] (docs/development/remote-jobs.md)

### G. CLI release

Tag `v-cli-<semver>` equal to the version in `apps/cli/Cargo.toml`; two owner approvals in `cli-release`. `v-cli-0.0.1` published 2026-11-21 (the only release); Cargo is at 0.0.11, untagged, so 0.0.11 is next. [code] (apps/cli/Cargo.toml:4; `gh release list`, 2026-12-05); [requirement] (docs/runbooks/cli-release.md)

## Commands

| Purpose | Command | Basis |
| --- | --- | --- |
| Check migration ledger (no change) | `pnpm db:migrate -- verify` | [code] (.github/workflows/deploy-production.yml) |
| Apply to staging | `pnpm db:migrate -- apply --target staging` | [code] (.github/workflows/deploy-staging.yml) |
| Apply to production | `pnpm db:migrate -- apply --target production --confirm-production` | [requirement] (docs/runbooks/release-rollback.md); refuses without the flag [code] (scripts/neon-migrate.mjs, `assertMutationTarget`) |
| Record deployed state | `pnpm db:migrate -- record --surface web --commit <sha>` | [code] (.github/workflows/deploy-production.yml) |
| Valid migration targets | local, ci, branch, staging, production | [code] (scripts/lib/neon-migrations.mjs:19) |
| Rollback (Actions) | Run workflow `Deploy Production Surfaces` with `rollback: true` and `rollback_reason`; optional `rollback_to` | [code] (.github/workflows/deploy-production.yml) |
| Rollback (laptop) | `node scripts/release/rollback.mjs --reason "..."` with `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `AGI_DATABASE_URL` set; `--dry-run`, `--to dpl_...` | [requirement] (docs/runbooks/release-rollback.md) |
| Upload candidate without promoting | prebuilt upload that skips the production domain (command in the workflow) | [code] (.github/workflows/deploy-production.yml) |
| Promote a candidate | `vercel promote <url> --yes` | [code] (.github/workflows/deploy-production.yml) |
| Mirror Linux CI lanes before a push | `pnpm remote:verify` (lists: `pnpm remote:list`) | [requirement] (docs/development/remote-jobs.md) |
| Test the deploy contract | `pnpm check:ci-guardrails` (also rejects re-enabled Vercel main auto-deploy) | [requirement] (docs/development/ci-and-deploys.md, Negative guarantee); script exists [code] (scripts/check-ci-guardrails.mjs) |
| Gate check of the workflow | `scripts/check-deploy-gates.mjs` reads `scripts/config/deploy-gates.json` | [code] |
| Migration dependency guard | `pnpm check:migration-dependencies`, `pnpm check:neon-migrations` | [requirement]/[code] (package.json:201) |
| Pre-push gate | `.husky/pre-push` runs `pnpm check:llm-operability`, `turbo run lint typecheck --affected` in a clean worktree | [requirement] (docs/development/ci-and-deploys.md) |
| Heavy local jobs | wrap in `scripts/dev/heavy-job.sh` | [requirement] (CLAUDE.md) |

Vercel build settings (pnpm version, build via `apps/web/scripts/build-with-chat.sh`, output apps/web/.next (not found)): [code] (vercel.json). Vercel `git.deploymentEnabled` is false, so a push never deploys by itself. [code] (vercel.json)

## Rules and traps

**Never without the owner saying so in that message** [requirement] (AGENTS.md section 6; R-01 in docs/decisions/2026-11-28-recorded-founder-instructions.md):

- Deploy to production or staging (Vercel CLI, workflow dispatch, rollback).
- Apply a production migration. The runner needs `--confirm-production`.
- Enable a disabled deploy workflow. An enabled one can deploy by itself on the next merge.
- Deploy or change Fly or the relay. Owner instruction: no Fly or relay deploy until told. [requirement] (R-02 in docs/decisions/2026-11-28-recorded-founder-instructions.md). Note the web release gate wants a verified relay, so this can block an enabled production workflow. [inferred] from deploy-gates.json.
- Push with `SKIP_PRE_PUSH=1` without disclosing it. [requirement] (docs/development/ci-and-deploys.md)
- Hand-edit lockfiles or edit an applied migration. [requirement] (AGENTS.md §5, §12)

**Traps**

1. The workflows being present does not mean they run. They are disabled; production is manual. [requirement] (docs/development/ci-and-deploys.md, Current state)
2. Migrations first, then code. Code reading a column not yet applied breaks routes; rollback does not undo a migration. `check:migration-dependencies` and `scripts/config/migration-dependency-allowlist.json` guard this. [requirement] (docs/runbooks/release-rollback.md)
3. Database is never rolled back. Forward-fix with a new numbered migration; destructive changes are a two-release sequence. [requirement] (docs/architecture/release-architecture.md, sections 5 and 10)
4. Rollback picks the newest READY deployment created before the serving one that production has served, not simply the newest READY. A rollback reason is required. [requirement] (docs/runbooks/release-rollback.md)
5. `scripts/config/rollback-floor.json` is `{"web": null}` now, so no floor is enforced; it has to be set before the next release. [code] (docs/runbooks/release-rollback.md, "The rollback floor")
6. The daily drift alarm stays red after a rollback by design. While Deploy Production Surfaces is disabled, as on 2026-12-26, the alarm does not run at all, so nothing tells you that production is behind. [requirement] (docs/runbooks/release-rollback.md)
7. Production concurrency group is `production-surfaces` with no cancel, so a cancelled run cannot skip the rollback step. [code] (.github/workflows/deploy-production.yml)
8. Staging is a preview build in the same Vercel project with its own Neon database, never a branch of production, and its own Clerk dev keys, Stripe test keys and Redis. `OPENROUTER_API_KEY` is Production only. Do not mark `NEXT_PUBLIC_*` values Sensitive. [requirement] (docs/development/ci-and-deploys.md). Nothing in the migrate tool checks that the staging database is not production. [requirement] (same file)
9. A commit trailer `Deployment: hold` runs CI but blocks automatic deploys. Unknown directives fail closed. [requirement] (docs/development/ci-and-deploys.md); implemented in `scripts/production-deploy-scope.mjs --automatic-deployment` [requirement]
10. There is no path that skips CI; a hotfix is a normal commit. Emergency levers are rollback, feature kill switches (`/api/admin/feature-flags/kill-switches`), or the laptop rollback script. [requirement] (docs/architecture/release-architecture.md, section 8)
11. Build must happen before migrating, so the migration is not applied for code that does not build. [requirement] (R-03 in docs/decisions/2026-11-28-recorded-founder-instructions.md; docs/runbooks/release-rollback.md step 0e)
12. Vercel author-email block: a commit whose author address is not verified on the deploying Vercel account is refused; the fix is in docs/development/troubleshooting.md (R-04 in docs/decisions/2026-11-28-recorded-founder-instructions.md).
13. `vercel-ignore-build.sh` skips builds for docs, `.github`, other apps, `crates`, `services` etc. and fails open. It only matters if Git deployments are on, and `git.deploymentEnabled` is false. [code] (vercel-ignore-build.sh, vercel.json)
14. Web-only coupling: the public Desktop shows the hosted web app, so a web deploy changes Desktop's renderer at once; mobile and extensions are older than the server for as long as users do not update. [requirement] (AGENTS.md §5; docs/architecture/release-architecture.md, section 5)
15. Mobile rollback levers: server rollback, kill switch, version disable, new store binary (no over-the-air path exists for a JavaScript fault), raising minimum contract version (mobile does not show the update message; recorded gap). [requirement] (docs/runbooks/release-rollback.md)
16. Secrets live in GitHub environments (`production-web`, `staging-web`, `production-railway`) and Vercel; none in the repo. Names: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_AUTOMATION_BYPASS_SECRET`, `AGI_DATABASE_URL`, `AGI_STAGING_DATABASE_URL`, `PAGER_WEBHOOK_URL`. Environment protection rules from `.github/rulesets/environments.json` may not be applied. [requirement] (docs/development/ci-and-deploys.md)

## Where the canonical document is

| Question | Canonical file | Note |
| --- | --- | --- |
| CI gate policy, staging tier, config names | `docs/development/ci-and-deploys.md` | Current state section says workflows are disabled |
| Shape of the whole release system, tags, artifacts, secrets | `docs/architecture/release-architecture.md` | |
| Running and updating our own machine | `docs/MAC_STUDIO_SETUP.md`, `docs/runbooks/self-host.md` | Prepared, not in use |
| Rollback, manual deploy order, drill, audit trail | `docs/runbooks/release-rollback.md` | |
| The gates a production promotion must keep | `scripts/config/deploy-gates.json` | Measured by `scripts/check-deploy-gates.mjs` |
| What production's migrations are at | `scripts/config/production-migrations-applied.json` | |
| Actual workflow behavior (wins over prose) | `.github/workflows/deploy-production.yml`, `deploy-staging.yml`, `deploy-signaling-server.yml` | Rank 2/3 in AGENTS.md §2 |
| Scheduled jobs | `vercel.json` `crons` plus `apps/web/app/api/cron/deployable-components.json` | |
| Migration tool targets | `scripts/lib/neon-migrations.mjs` | |
| Other release runbooks | `docs/runbooks/cli-release.md`, `desktop-electron-macos-release.md`, `desktop-macos-release.md`, `mobile-store-first-release.md` | Not read in depth |
| Backup and restore | `docs/runbooks/database-backup-restore.md` | Cited by the rollback runbook; not opened |

## Gaps in the documents

- The web release gate wants a verified relay from the Fly job, while the relay is not deployed (R-02) and its workflow is off, so enabling the production workflow alone would not let a deploy through. [code] (.github/workflows/deploy-signaling-server.yml; scripts/config/deploy-gates.json)
- `docs/runbooks/release-rollback.md` says the rollback is 'approved' through the `production-web` environment; the architecture doc says approval is only 'where configured'. Whether any reviewer rule is actually applied is [unknown].
- Who may deploy: docs/development/ci-and-deploys.md, "Who may deploy" (R-01 in docs/decisions/2026-11-28-recorded-founder-instructions.md).
- The 'executed' state is not recorded in the repo: no document records a real run of the staging gate, the canary, or the rollback drill result, so none of it is verified here.
- Whether the `Deploy Production Surfaces` disable date is 2026-11-11 (runbook) or a different one (ci-and-deploys says only 'disabled_manually') is a minor inconsistency in dating.

## Key facts

| Fact | Basis | Source |
|---|---|---|
| Production web is deployed manually with the pinned Vercel CLI from a clean worktree; the production and staging workflows exist but are disabled in GitHub. | stated requirement | `docs/development/ci-and-deploys.md, Current state`; `docs/architecture/release-architecture.md, Current state` |
| vercel.json sets git.deploymentEnabled to false, so no push or merge deploys through the Vercel Git integration. | read in the code | `vercel.json:10-12` |
| Hosting is Vercel (Next.js framework, output apps/web/.next, build via apps/web/scripts/build-with-chat.sh, pnpm pinned in install and build commands). | read in the code | `vercel.json:2-9` |
| Scheduled background jobs are Vercel crons hitting /api/cron/* routes inside the one Next.js service; there is no separate worker deployable or broker. | read in the code | `vercel.json crons`; `docs/development/ci-and-deploys.md background components section` |
| Production deploy workflow triggers on a completed CI run and runs jobs only for a successful, push-triggered, main-branch, same-repository run, deploying the exact head_sha. | read in the code | `.github/workflows/deploy-production.yml`; `scripts/config/deploy-gates.json requiredConditions` |
| The production workflow never applies migrations to production; it runs 'db:migrate -- verify' before deploy and 'db:migrate -- record' after. | read in the code | `.github/workflows/deploy-production.yml` |
| Manual production order (R-03) is: build the candidate without promoting, apply migrations (no backup branch, D-2026-12-03-02) with --confirm-production, record applied-through number, then probe and promote code. | stated requirement | `docs/runbooks/release-rollback.md` |
| The migration runner refuses production mutation without --confirm-production and accepts targets local, ci, branch, staging, production. | read in the code | `scripts/neon-migrate.mjs`, `assertMutationTarget`; `scripts/lib/neon-migrations.mjs:19` |
| Recorded production migration state: applied through 486 on 2026-12-21; the latest migration file is 0506_purchases_keep_what_is_left.sql. | read in the code | `scripts/config/production-migrations-applied.json`; `apps/web/db/neon/0506_purchases_keep_what_is_left.sql` |
| Staging workflow applies migrations to a persistent separate staging database, deploys a preview build, verifies it and publishes a staging-web commit status that production waits for. | read in the code | `.github/workflows/deploy-staging.yml`; `.github/workflows/deploy-production.yml` |
| Production deploy canaries the new deployment on its own URL before promoting to production domains, then verifies the serving path; a failure after deploy triggers vercel rollback to the previously serving deployment. | read in the code | `.github/workflows/deploy-production.yml` |
| Rollback is a workflow_dispatch with rollback true and a required reason, or node scripts/release/rollback.mjs from a laptop; it reverts code only, never the database. | read in the code | `.github/workflows/deploy-production.yml`; `docs/runbooks/release-rollback.md`; `scripts/release/rollback.mjs` |
| The rollback floor file is currently {"web": null}, so no oldest-allowed deployment is enforced. | read in the code | `scripts/config/rollback-floor.json` |
| Production concurrency group production-surfaces does not cancel in progress, so a cancelled run cannot skip the rollback step. | read in the code | `.github/workflows/deploy-production.yml` |
| A daily production-drift job at 07:00 UTC fails if production does not serve main HEAD; it does not run while the workflow is disabled. | read in the code | `.github/workflows/deploy-production.yml`; `docs/architecture/release-architecture.md, Current state` |
| The signaling workflow is switched off (read 2026-12-26). When on, its Railway job runs after green CI on main only when the `RAILWAY_PUBLIC_URL` repository variable is set (it was unset on 2026-12-05); Fly.io deploy runs only on manual dispatch (deploy_target fly or both). | read in the code and in live repository settings | `.github/workflows/deploy-signaling-server.yml` |
| The web release gate requires a verified relay (production-relay context from the Fly job) in addition to green scanning and zero open alerts. | read in the code | `scripts/config/deploy-gates.json releaseReadiness`; `scripts/config/deploy-gates.json gates release-readiness` |
| A Deployment: hold git trailer lets CI run but blocks automatic staging, production and signaling deploys; unsupported directives fail closed. | stated requirement | `docs/development/ci-and-deploys.md commit-level deployment hold section` |
| Required status gates for a production mutation are CI, CodeQL analysis, Priority Level 1 tests and Security scanning on the exact commit. | read in the code | `scripts/config/deploy-gates.json releaseReadiness.workflows` |
| Client apps (CLI, Desktop Electron, mobile, VS Code, Chrome) are released by their own tags and cannot be rolled back; the only remedy is a new version, a kill switch or a version disable. | stated requirement | `docs/architecture/release-architecture.md, sections 1 and 4`; `docs/runbooks/release-rollback.md` |
| The release audit trail is table public.release_events (migration 0263), append-only and hash-chained, readable at /admin/releases and GET /api/admin/releases. | stated requirement | `docs/runbooks/release-rollback.md` |
| api:GET /api/version reports the serving commit, deployment id, environment, region, migration state and a model registry digest. | read in the code | `apps/web/app/api/version/route.ts:1-45` |
| Per owner instruction, nothing is deployed unless the owner says so in that message, and no Fly or relay deploy happens until told. | stated requirement | `docs/decisions/2026-11-28-recorded-founder-instructions.md` (R-01, R-02) |
| vercel-ignore-build.sh skips builds when only docs, .github, other apps, crates, services or similar change, and builds on any doubt. | read in the code | `vercel-ignore-build.sh`; `vercel.json ignoreCommand` |
| Pre-push hook runs the guard chain and affected lint and typecheck in a detached clean worktree of HEAD; SKIP_PRE_PUSH=1 is emergency only and must be disclosed. | stated requirement | `docs/development/ci-and-deploys.md local fast gate section` |
| A separate artifact-sandbox origin is deployed by the same production workflow (deploy-sandbox) and its isolation headers are checked after promotion. | read in the code | `.github/workflows/deploy-production.yml`; `scripts/config/deploy-gates.json sandbox-isolation-headers` |

## Open questions

- Do the production-web, staging-web and production-railway environments carry required reviewers? .github/rulesets/environments.json declares intent; applied state is unknown.
- Is any relay live? The signaling workflow is off, Fly deploys only by dispatch (R-02: no Fly change until told), and only the Fly job satisfies the web release gate's relay check. Whether a relay currently serves is [unknown].
- Does the manual deploy run the same gates (canary, env reconcile, release-gate) as the workflow? No document says; the manual procedure is only described in outline.
- Where is the staging origin served from, since no persistent origin or custom domain is required and the staging URL is only a hand-made alias?
- Product choice: whether to re-enable the automatic workflows or keep manual owner-run deploys is undecided in the code.
- The Vercel author-email block and its fix are in docs/development/troubleshooting.md (R-04 in docs/decisions/2026-11-28-recorded-founder-instructions.md).

## Project documents found out of date

None known.
