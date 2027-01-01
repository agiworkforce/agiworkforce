# CI and Production Deployment Policy

Status: Current
Owner: Platform/release
Last updated: 2027-01-01

"Current state" and "Schema prerequisites" were read on 2026-12-26; the rest was last read on 2026-12-24.

## Current state

Read on 2026-12-26: `Deploy Production Surfaces`, `Deploy Staging Web`, `Deploy Signaling Server`,
`Release Desktop` (retained Tauri) and `Build & Upload Windows Installer` are disabled by hand on GitHub, so
none runs on a merge. Every other workflow named in this file is active. The list is kept in
`docs/architecture/release-architecture.md`, "Current state"; read it again with `gh workflow list --all`. Production web is
deployed manually with the pinned Vercel CLI from a clean worktree: `vercel pull`,
`vercel build --prod`, `vercel deploy --prebuilt --prod --skip-domain`, the production
migrations, then `vercel promote`, verification and the deployment record. The ordered recipe is
`docs/architecture/release-architecture.md`, section 12; the migration steps are
`docs/runbooks/release-rollback.md`. `/api/version` on the production origin reports the
commit it serves, and the migration high-water mark, which is null while the database does not answer.

What production's database has applied is recorded in `scripts/config/production-migrations-applied.json`
(`appliedThrough`, `recordedAt`, `ledgerCommit`), which owns that fact. On 2027-01-01 it
records every migration through 0522 as applied. `main` merges
through the merge queue (see "Merge queue"). The sections below describe the contract the
disabled workflows enforce, and what re-enabling them restores; they are not the path
production takes today.

## Who may deploy

Production and staging deploys, production migrations and workflow dispatches happen only when the
founder asks for that deploy in the current request; pushing to `main` is not a deploy request.
The Remote Control relay on Fly is not deployed, scaled or reconfigured until the founder says so,
and a web deploy does not include it (`docs/decisions/2026-11-28-recorded-founder-instructions.md`, R-01 and R-02).

## Checks without GitHub

This is the rule once the repository is private (D-2027-01-01-02 in
`docs/decisions/2027-01-01-vercel-first-private-repository.md`). While it is public, GitHub's `CI complete`
stays the record and `pnpm checks` gives the same answer earlier.

`pnpm checks` runs the jobs of `ci.yml`, `test-l1.yml` and `repo-operability.yml` for one commit on the
machine it is started on, a Mac or a Linux cloud session, without GitHub, E2B or any key.
`scripts/remote-ci/lanes.mjs` reads the jobs from the workflow files of that commit, so there is no second
list of checks: a job added to a workflow is a lane here the same day.

```bash
pnpm checks                    # HEAD: every lane the change against origin/main touches
pnpm checks --all              # every lane, as a push to main
pnpm checks --weekly           # --all, and the weekly workflows that need no account
pnpm checks --lane ci/database # only lanes whose id contains the text
pnpm checks --list             # what would run here, what cannot, and why
pnpm checks --status           # the recorded result of HEAD; starts nothing
```

- **What it tests.** The committed version only, in a copy of its own (on a Mac in `~/Library/Caches/agi-checks`) that is
  deleted afterwards. The copy borrows the objects of your repository and none of its branches, settings, hooks or
  replaced commits, so nothing a lane does to Git reaches you. Commit first; fetch `origin/main` first too, because the change is
  measured against it.
- **What a lane sees.** A new home, empty but for links to downloads: pnpm's package store, Cargo's `registry` and `git` folders, the
  Rust toolchains, and the caches of corepack and uv. Lanes write to those, as your own installs do. Browsers they download go to
  `~/.cache/agi-checks/ms-playwright`, not to yours. Of your shell a lane gets `PATH`, your user name, the places of Java and Xcode, and the proxy and
  certificate settings; a proxy address that holds a password is passed on with them. Its clock is UTC, as on GitHub.
- **Your sign-ins.** No key in your shell, no token of Cargo, npm or pnpm, no Git setting and no `gh` sign-in is in the lane's home or environment. Git asks no
  password helper, neither yours nor Apple's keychain, and does not use ssh. **This is not a wall.** A lane runs as your user: a program that opens
  `~/.cargo/credentials.toml` by its full path, or starts `ssh` itself, reaches what you can reach. Run `pnpm checks` only on code you would
  run yourself; code of a stranger belongs in a cloud session.
- **What it never does on your machine.** It installs no software and asks for no administrator rights: a lane that would use `sudo`, Homebrew or `apt` is
  listed as not checked, and those programs refuse inside every lane. A missing Rust toolchain stops the lane with the command to install it.
- **How many at once.** The heavy-job slots of the machine (`scripts/dev/heavy-job.sh --slots`), which the command takes
  itself: start it **without** `heavy-job.sh`. Lanes that drive a browser or serve pages run one at a time, and wait up to
  15 minutes when another program holds their port. `--jobs 1` leaves the machine to others.
- **Postgres.** A new server per lane on a free port, from Postgres.app, Homebrew or Ubuntu's packages, or a Docker container.
  It never touches a server that already runs. Postgres needs pgvector.
- **The result.** A table, the log of each failed lane, and `~/.cache/agi-checks/results/<commit>.json`, outside the
  repository. Exit 0 means that every lane you asked for and this machine can run passed, 1 that one did not, 2 that nothing could start. With `--lane` you ask only for those
  lanes, and each of them has to run and pass, so the exit code can be 0 while the table, which shows every lane of the change, says `NOT GREEN`.
  Running it again on the same commit repeats only what failed or never ran; `--fresh` repeats everything.
- **Whether it may be merged** is the answer of `pnpm checks --status` alone. It exits 0 and says `GREEN` only when every lane the change touches and this machine can run passed,
  no other lane failed on this commit, the lanes were chosen against the present `origin/main`, and the commit holds all of `origin/main`. Otherwise it says what is missing. A commit that is on `main` already
  is green for the change it brought when that was checked before the merge; one that nobody checked before needs `pnpm checks --all`. It asks GitHub nothing, so run `git fetch origin main` first.
- **Not checked is not passed.** A lane the machine cannot run is listed under "NOT CHECKED" with the reason and is never counted.
  A Mac cannot run the Linux desktop and native lanes; a cloud session cannot run the iOS simulator and the macOS
  lanes; neither runs Windows. Between them they have every lane but the two Windows ones.

### Who runs what before a merge

Once the repository is private GitHub holds nothing back: no rule, no required check, no merge queue.

1. Bring the branch up to date with `origin/main` and commit.
2. Whoever wants to merge runs `pnpm checks` on that commit. A change to `apps/desktop/src-tauri`, `crates/` or `apps/cli`
   runs it twice: on a Mac and in a cloud session, because each leaves out lanes the other has. A change to `apps/mobile` needs the Mac.
   A change to `tools/improvement-runner` also runs `pnpm test:improvement-runner`, which is in no lane.
3. After `git fetch origin main`, `pnpm checks --status` says `GREEN`. Its output, the "NOT CHECKED" list included, goes into the
   pull request. A lane that is not green is fixed, not explained away.
4. Somebody other than the builder has reviewed the change.
5. Merge. If `main` moved after step 2, start again at step 1. The merge commit then has the same files as the checked
   commit, and `pnpm checks --status` on `main` finds that result.
6. Once a week, and before a release, run `pnpm checks --weekly` on `main` in a cloud session.

### A cloud session

A cloud session is a new Ubuntu 24.04 machine with 4 processors, 16 GB of memory and 30 GB of disk, where work is done as root,
with the repository cloned and no secrets. Node 24, Postgres 16 and Docker are installed but not ready to use
([what it offers](https://code.claude.com/docs/en/cloud-environments), read 2026-12-31). The `SessionStart`
hook in `.claude/settings.json` runs `scripts/cloud-session-setup.sh`, which installs in the background what
is missing (the pinned pnpm, the packages, pgvector, Rust, Playwright's Chromium, the full history of `main`) and says in one line what is
ready. Outside a cloud session the script exits at once.

- Before the first check: `bash scripts/cloud-session-setup.sh --wait`. Its log is `/tmp/agi-cloud-setup.log`.
- Lanes run there as the user `agi-checks`, who may use `sudo` as on GitHub's machines. Postgres refuses to start as root.
- One lane at a time: the machine has one heavy-job slot. Start `pnpm checks` in the background, because a command in the foreground ends
  after ten minutes.
- State on 2026-12-31: written from the documentation and tested with stand-ins for every program; not run in a cloud session yet. The first
  one proves it.
- The hook does not run in a session with several repositories or in the cloud threads of a project; there, run the command above
  by hand.

**What the owner sets up once**, at <https://claude.ai/code>:

1. Before the repository becomes private: install the Claude GitHub App on it
   (<https://github.com/apps/claude/installations/new>), or run `/web-setup` in a terminal. Without one of them a cloud session
   cannot clone a private repository.
2. On the screen for a new session, select the first control in the row under the message box, open **Environments** (or look under
   **Cloud**), point at the environment and select its settings icon. **New environment** makes another one.
3. **Network access**: keep **Limited**, keep **Allow package managers** checked, and add these to **Allowed domains**, one per line:

   ```text
   cdn.playwright.dev
   semgrep.dev
   www.postgresql.org
   apt.postgresql.org
   update.code.visualstudio.com
   vscode.download.prss.microsoft.com
   ```

   They serve the test browser, the rules of the security scan, the Postgres 17 programs of the weekly restore drill, and the VS Code of its
   own test. Everything else the workflow files name is on the default list; the first session will show whether that is all of it.

4. **Environment variables**: none. Anyone who uses the environment can read them, and no check needs a key.
5. **Setup script**, optional, so that later sessions start from a saved disk. It is saved only when it ends within about five minutes:

   ```bash
   #!/bin/bash
   setup=$(find / -maxdepth 6 -path '*/scripts/cloud-session-setup.sh' -not -path '/proc/*' 2>/dev/null | head -1)
   [ -z "$setup" ] || CLAUDE_CODE_REMOTE=true bash "$setup" --wait || true
   ```

6. **Save changes**, start a new session, and ask for `bash scripts/cloud-session-setup.sh --wait`.

### What runs on GitHub once the repository is private

Nothing by itself, except releases and deploys. `scripts/config/private-workflows.json` names every workflow in one of three lists, and
`pnpm check:ci-guardrails` works out which jobs each event would start and fails when a check would:

- **By hand**: the checks. Their jobs carry the condition "public, or started by hand", so a push or pull request ends in a skipped run that costs no
  minute. **Actions**, the workflow, **Run workflow** still works and uses the included minutes. Windows needs it
  before a CLI or Windows release (CI, lanes `windows`).
- **Switched off** with `gh workflow disable`: four scheduled ones that read production or call paid models
  (`docs/runbooks/private-repository.md`, Part 3).
- **Unchanged**: releases, deploys, and what only follows them.

| Scheduled on GitHub today                          | Without GitHub                                                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Recovery Drills (restore a backup), weekly         | `pnpm checks --weekly` in a cloud session or with Docker; it needs Postgres 17                                                                   |
| Rust Security (`cargo audit`), weekly              | `pnpm checks --weekly` in a cloud session                                                                                                        |
| Dependency audit of the JavaScript packages        | the lane `ci/security` of every `pnpm checks --all`; a new advisory shows only when somebody runs it                                             |
| Security scanning (images, Terraform), weekly      | `pnpm checks --weekly` with Docker                                                                                                               |
| Cross-version and cross-surface, weekly            | `pnpm checks --weekly`                                                                                                                           |
| AI output quality evals, weekly                    | `pnpm checks --weekly` runs the offline part; the paid part has no key today and runs only by hand, `pnpm evals:live`                            |
| Desktop E2E Tests, weekly                          | the lane `ci/desktop-e2e` runs the deterministic suites whenever Desktop changes, and with `--all`                                               |
| Model Probe, weekly                                | lost as a schedule. By hand: `pnpm probe:models` with the provider keys. `/api/cron/evaluate-model-rollout` only watches models being rolled out |
| Clerk Bot Protection, daily                        | lost as a schedule. By hand: `node scripts/check-clerk-bot-protection.mjs --target production`                                                   |
| Environment Drift, every six hours                 | lost. It last measured production on 2026-10-13. By hand: `node scripts/check-env-drift.mjs --scope web --target production`                     |
| Rollback Drill, weekly                             | lost; it has no credential yet, so it has not measured anything                                                                                  |
| AGI Guardian, nightly                              | lost; it only reported, and never blocked                                                                                                        |
| CodeQL, weekly                                     | lost: GitHub sells it for private repositories. Semgrep, `cargo audit` and `cargo deny` remain                                                   |
| Web Container Drill, weekly                        | `pnpm checks --weekly` with Docker                                                                                                               |
| Alarm when production does not serve `main`, daily | its workflow, Deploy Production Surfaces, is switched off already. `/api/version` says which commit is live                                      |

## Production invariant

A production mutation requires successful `CI`, `CodeQL analysis`, `Priority Level 1 tests`
and `Security scanning` runs for the exact commit being deployed. The required
workflow list is owned by `scripts/config/deploy-gates.json`. A branch name is
not sufficient evidence because it can move between validation and deployment.

- Web production is owned by
  `.github/workflows/deploy-production.yml`. It accepts only a successful,
  push-triggered `CI` `workflow_run` for `main` from this repository, checks out
  `workflow_run.head_sha`, builds with the pinned Vercel CLI, and deploys only
  the prebuilt artifact. Its `staging-gate` job holds the promotion until the
  staging origin has served and passed verification for that same commit.
- Web staging is owned by `.github/workflows/deploy-staging.yml`, described
  under "Staging tier" below.
- `vercel.json` disables automatic Git deployments for all branches, preventing
  the Vercel Git integration from racing CI-owned deployments. Staging and
  production use the explicit workflow paths described here.
- Signaling production is owned by
  `.github/workflows/deploy-signaling-server.yml`. Its automatic Railway path
  uses the same successful-`CI` and exact-SHA gate, and the `deploy-railway` job also needs
  the repository variable `RAILWAY_PUBLIC_URL`, which was unset on 2026-12-05, so the ten most recent successful runs
  skipped the Railway job (Fly runs only by dispatch) (`docs/architecture/release-architecture.md`, "Current state").
  A manual Railway/Fly run
  first queries GitHub for a successful push-triggered `CI` run on the selected
  SHA and fails closed if no such run exists.

The Express API gateway that used to hold the second staging tier was deleted on
2026-08-17. Nothing deploys it and nothing reads its `staging-gateway` or
`production-gateway` environments;
`scripts/founder/provision-deploy-environments.sh` carries the command that
removes them.

The former local environment-push and global Fly setup helpers were deleted;
neither is a deployment path. Production environment values belong in the
protected Vercel/GitHub environments, and changing them does not implicitly
redeploy an unverified worktree.

## Schema prerequisites

Source publication does not imply a production migration. The production workflow
unconditionally runs `pnpm db:migrate -- verify` before building the web artifact;
the migration runner rejects pending or drifted migrations. A coordinated source
dependency in `scripts/config/migration-dependency-allowlist.json` never updates
the production high-water mark or waives this deployment gate.

Read `scripts/config/production-migrations-applied.json` before promoting code that reads a migration newer
than its `appliedThrough`; compare it with the newest file in `apps/web/db/neon`. None was
waiting on 2027-01-01. A migration that code reads is applied
before that code is promoted, never after.

The recovery-batch store requires migration 0394, which is below the `appliedThrough` record and so
already applied. Migration 0394 invalidates unacknowledged pending recovery-code batches; existing enrolled
recovery keys survive. A publication carrying `Deployment: hold` leaves the
production database and serving artifact unchanged while normal CI still runs.

## Negative guarantee

A failed, cancelled, skipped, or neutral upstream `CI` run cannot allocate a
production deployment job:

1. GitHub emits the `workflow_run` completion event.
2. The workflow checks `conclusion == 'success'`, `event == 'push'`,
   `head_branch == 'main'`, and same-repository ownership before checkout.
3. The affected-surface classifier runs only for an eligible upstream result.
4. Production jobs require the classifier output and deploy the immutable
   upstream `head_sha`.

`pnpm check:ci-guardrails` tests this negative contract and also rejects a
re-enabled Vercel `main` auto-deploy.

## Commit-level deployment hold

A commit with a Git trailer `Deployment: hold` still runs every normal CI check,
but its successful CI result does not automatically deploy staging, production
web, the artifact sandbox or signaling, publish the signaling container, or
change the production queue. Environment reviewer policies and secrets are not
changed. `scripts/production-deploy-scope.mjs --automatic-deployment` reads the
checked-out HEAD through Git's trailer parser and emits `allowed=true|false`;
nonempty unsupported Deployment directives and unreadable metadata fail closed.
Body prose and fenced examples are not release instructions.

Without the trailer, automatic deployment keeps its existing behavior. Explicit
manual staging/service dispatches retain their prior gates and behavior. For a
later automatic release, use a reviewed candidate without the hold trailer and
the existing CI/reviewer process. Surface selection still measures the last
shipped commit, so held changes are not lost from the next release. The
production drift alarm remains truthful while main is deliberately unshipped.

## Staging tier

`.github/workflows/deploy-staging.yml` owns the web staging tier. Its automatic
trigger uses the same successful, push-triggered `CI` `workflow_run` as
production and checks out the same `workflow_run.head_sha`. Staging builds with
Vercel's preview environment; production builds separately with production
values. They share a source commit, not an identical built artifact. A manual
staging run uses the selected commit and does not establish that CI passed.

It has no affected-surface filter. Except for an explicit deployment hold,
staging tracks `main` commit for commit because the production gate below waits on it: a staging deploy skipped by a
scope classifier would be a commit production could never promote.

What the run does, in order:

1. Applies every pending migration to the persistent staging database with
   `pnpm db:migrate -- apply --target staging`. That database keeps its state
   between deploys, so a migration meets real rows here before it meets
   production. CI's `database` job proves the same migrations apply to an empty
   Postgres; it cannot prove they apply to data.
2. Builds and deploys the prebuilt artifact with the same pinned Vercel CLI.
3. Confirms the fresh deployment URL belongs to the configured Vercel project
   and owner and is a ready preview.
4. Runs `scripts/verify-deployment.mjs --vercel-preview` against that protected
   HTTPS origin, using the project's automation bypass secret only in an HTTP
   header. Redirects are not followed. The serving-path and commit checks are
   the same ones the production gate uses.
5. Records the deployment at target `staging` in the migration ledger and posts
   a staging deployment summary to the run.

`deploy-production.yml`'s `staging-gate` job then waits for that run's verdict
before `deploy-web` starts. A staging run that fails, is cancelled, or never
completes within 25 minutes stops the promotion. Eligible automatic and manual
runs fail when the protected staging credentials are missing and publish a
failed verdict for their exact commit. Production also rejects legacy success
statuses whose description says staging was not provisioned. Provisioning and
successful verification are required before promotion.

## Background components

Every background worker, the scheduler, the queue drain, billing reconciliation,
retention and purge, connector refresh, retrieval indexing, sandbox reclaim and
the health probe, runs as a cron route inside the one Next.js service. There is
no separate worker deployable and no message broker; the queue is Postgres
(`apps/web/db/neon/0208_background_jobs.sql`) with its per-queue policy in
`apps/web/lib/jobs/job-queues.ts`.

`apps/web/app/api/cron/deployable-components.json` is what makes each of them an
independently versioned, releasable component anyway. Every entry carries a
role, a version, a changelog, the queues it produces into or claims from, and
what happens to the work it holds when a deployment replaces it mid-run. That
last field is the compatibility answer a deploy needs: a component recovers
either on the next tick, because its work is bounded and idempotent, or by lease
expiry, because it claimed rows from a queue and a replaced instance simply lets
the lease lapse.

`apps/web/app/api/cron/deployable-components.test.ts` is the gate. It runs in
CI's `js-verify` lane, so it is inside `CI complete` and therefore inside the
production promotion: a cron route with no registry entry, a registry entry with
no route, an unknown queue name, a lease claimed by a component that consumes
nothing, or a version with no changelog entry fails the build. Both deploy
workflows print the roster with its versions into the run summary, so a
deployment record says which component versions it carries.

The repository-guard jobs in `ci.yml` and `repo-operability.yml` each have a
45-minute job budget, including setup and the full blocking
`pnpm check:llm-operability` chain. The finite budget accommodates cold Cargo
protocol generation and variable runner speed. It does not skip checks or turn
failures into warnings; `scripts/ci-infrastructure.test.mjs` verifies the chain
remains unconditional and blocking in both jobs.

Every step that refreshes the package index on a GitHub-hosted Linux runner (`apt-get update`,
`apt update`, `playwright install --with-deps`, `playwright install-deps`) is preceded by the step
"Disable the Microsoft apt source", which runs
`.github/actions/disable-microsoft-apt-source/disable.sh`. The runner image keeps a
`packages.microsoft.com` source for PowerShell, no job here installs from it, and when it answers 403
every package index refresh fails with "no longer signed" and exit 100, Playwright's included. The
script comments out one-line entries and adds `Enabled: no` to deb822 stanzas whose host is exactly
that one. It changes nothing off a GitHub-hosted Linux runner, prints
`Disabled apt source in <file>: <url>` for each entry, and cannot fail the job; a job log without
that line means the source was not found and the job still depends on it. A job inside a container
is the only exception, named with its reason in `scripts/disable-microsoft-apt-source.test.mjs`,
which fails when a step using one of those four command forms lacks the guard step or cannot reach
the script.

## Path and cancellation policy

`scripts/production-deploy-scope.mjs` owns every path list. `classifyDeployScope` decides which
surfaces a deployment rebuilds. `CI_LANES` decides which CI jobs run, for `ci.yml`, `test-l1.yml`,
`security-scanning.yml` and `codeql-analysis.yml`. None of these four picks its lanes with a path filter of its own.

### Which CI lanes run

Each lane is one job (or one matrix) with the inputs it reads. `decideCiLane` is the only place a
lane is skipped:

- **Push to `main`:** a lane runs when one of its inputs changed since the last `main` commit on
  which that same lane passed. The scope job finds that commit through the Actions API with the
  workflow token. It reads up to 50 completed `main` push runs, judges each lane by its own jobs
  (`filter=latest`, every job of the lane `success`), and accepts only commits that are ancestors
  of `HEAD`. A lane that failed, was cancelled or was skipped stays measured from its last green
  commit, so a red lane keeps running until it passes. It is never hidden behind a one-commit diff.
- **Pull request:** a lane runs when the pull request changed one of its inputs, measured from the
  merge base.
- **Merge group:** a lane runs when the group changed one of its inputs since
  `merge_group.base_sha`, as a pull request is measured from its merge base, and the
  always-on-`main` lanes run too. A lane that is red on `main` but untouched by the group runs on
  the next `main` push, not in the group. The scope job checks that the checkout
  is `merge_group.head_sha` and that the base is its ancestor; otherwise every lane runs whole.
  Laptop proofs are never accepted for a group.
- **Schedule, manual run, other branches:** every lane runs.
- **Fail closed:** a lane runs over its whole graph when it has no green run on record, when the
  API lookup or the Git diff fails, or when an input that changes every lane changed. Those inputs
  are the workflow file itself, the selector, `.github/actions/`, `patches/`, the root manifest,
  lockfile, workspace, Turbo, TypeScript, ESLint and Vitest configuration, and `.nvmrc`.
- **Always on `main`:** repository guards (no job condition at all), Postgres migrations and RLS,
  contracts and schemas, and Priority Level 1 tests (`alwaysOnMain`) run on every `main` commit
  whatever changed. Contracts and Priority Level 1 tests were unconditional on `main` before lane
  selection, and they stay that way.
- **Turbo base:** lint, typecheck, the JavaScript test shards and the build pass the lane's base to
  `turbo --affected` as `TURBO_SCM_BASE`. Without it, Turbo measures a push from the previous push
  and would pass over a package an earlier red commit broke. A base of `all` runs the whole graph.
- **Workflow conclusion:** every release-gate workflow keeps its scope job, which always runs and
  succeeds. A run whose jobs were all skipped concludes `skipped`, and the release gate accepts
  only `success`. `check-ci-guardrails.mjs` and `production-deploy-scope.test.mjs` hold this and
  forbid push path filters on those workflows.
- **Run verdict:** a job's `if:` fails open, so a missing or garbled scope output would skip a lane
  without failing anything. `ci-complete` in `ci.yml`, and the `complete` job in `test-l1.yml` and
  `security-scanning.yml`, run `production-deploy-scope.mjs --ci-complete`. It fails the run unless
  every lane output is exactly `true` or `false`, every selected lane's job ended `success`, and the
  JavaScript test matrix matches the selected test lanes. A lane may name `after` jobs that join
  its job's parts (they need the lane job alone and run whenever it ran); the verdict requires
  each of them too. CodeQL has no such job, because on a private repository its scope step is
  skipped by design and its Rust output is empty.
- **Coverage lane:** `test-l1.yml` measures coverage in parallel parts: the web suite as four
  vitest shards and every other project together, which also runs the Priority Level 1 tests
  (`node scripts/run-coverage.mjs --project <path> --shard i/n` or `--except <path>`, each with
  `--out`). `coverage-merge` joins them with `pnpm test:coverage:merge` and applies the floors; a
  part that never arrived, a project measured twice, or a failure in any part fails the merge.
  A project with its own line floor is never sharded. `pnpm test:coverage` still runs every
  project in one process for a local check.

Lane inputs, in brief:

| Lane                                               | Inputs                                                                                                                                  |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| JS lint, typecheck                                 | any pnpm workspace package (`apps/`, `packages/`, `services/`, `infrastructure/`)                                                       |
| JS tests, web shards                               | `apps/web`, `packages/`, the shipped skill catalog, and the files its tests read elsewhere                                              |
| JS tests, mobile                                   | `apps/mobile`, `packages/`, and the files its tests read elsewhere                                                                      |
| JS tests, shared packages and other apps           | every other workspace package, the database WebSocket proxy, and the files its tests read elsewhere                                     |
| JS build and packaging                             | web, Chrome extension, VS Code extension, signaling server, `packages/`, the shipped skill catalog                                      |
| Postgres migrations and RLS                        | always on `main`; on pull requests `apps/web`, `packages/`, migration tooling                                                           |
| Security scans (dependency audit, Semgrep)         | anything except documentation (`docs/`, `audit/`, `knowledge-base/`, root `*.md`)                                                       |
| Contracts and schemas                              | always on `main`; on pull requests `packages/`, the files shared-package tests read, the model-registry crate, Cargo and toolchain pins |
| E2E lanes                                          | the matching `classifyDeployScope` surface                                                                                              |
| Native lanes (Linux, macOS, Windows, GPUI, clippy) | `classifyDeployScope` native inputs                                                                                                     |
| Priority Level 1 tests                             | always on `main`; on pull requests every JavaScript test lane's inputs, `crates/`, `tools/evals`, coverage tooling                      |
| IaC scan                                           | `infrastructure/`, Dockerfiles, Terraform, YAML, scan allowlist                                                                         |
| Container scans                                    | what each Dockerfile copies, the scan allowlist, ZAP rules for web                                                                      |
| CodeQL Rust                                        | `*.rs`, `Cargo.toml`, `Cargo.lock` (JavaScript, Ruby and Actions always run)                                                            |

Native lanes run on pull requests that change a native input, so a pull request proves what
`main` will run. GitHub's runners cost nothing while this repository is public; in a private
repository none of this starts by itself ("Checks without GitHub").

### Where jobs run

Once the repository is private the checks run with `pnpm checks` ("Checks without GitHub" above). This section is about the jobs
GitHub still starts then: releases, and a check somebody starts by hand. The steps to go private are in
`docs/runbooks/private-repository.md`.

**One switch.** Every Linux and macOS job carries the same `runs-on` expression, defined once per
workflow as a YAML anchor. It names our own runner only when the event says the repository is private
and the repository variable `AGI_RUNNERS` is `own`; anything else, a missing visibility included, gives
GitHub's image. `scripts/lib/ci-runners.mjs` builds the expression from `scripts/config/ci-runners.json`,
and `pnpm check:ci-guardrails` fails a job that names one of our labels any other way, or names a
GitHub image without a reason in that file's `hostedOnly` list. That list holds Windows, the x64
builds, the jobs that hold a signing, store or production credential, and the improvement runner's tests, which
run a pull request's code with `sudo`.

**What it costs.** A push or a pull request costs nothing. One pull request with every lane took 547 Linux, 55 macOS and 27 Windows
minutes on 2026-12-24, about $7 at the list price of a private repository. That is why `CI` is started by hand only with lanes `windows`.

**Windows inside the $12.** The two Windows lanes took 27 to 61 minutes and the two Windows CLI builds
32 minutes on GitHub's public machines. If the smaller private ones take twice as long, one CLI release
uses at most 186 Windows minutes ($1.86) and 32 hosted Linux minutes ($0.19): about $2.05. $12 covers
five such releases a month. The spending limit is zero, so the sixth would stop, not bill.

**Storage.** A private repository on Free has 500 MB for artifacts. CI artifacts are kept for one day
there, and the 45 MB web Playwright report is kept only when the run failed.

**Deploy gate.** The deploy workflows accept only a commit whose `push` runs of CI, CodeQL, Priority Level 1 tests and Security
scanning are green. A private repository has no such runs, so those workflows, which are switched off today, would
refuse every commit. Production is deployed by command, and the person who does it runs `pnpm checks --status` on the commit first.
Required reviewers and environment rules do not apply to a private repository on Free,
and GitHub ignores its environment secrets. `production-deploy-scope.mjs --release-ready` therefore
refuses a private repository's commit unless the repository variable `AGI_DEPLOY_APPROVED_SHA` holds
that exact commit; `check:deploy-gates` holds every release step to passing it. Open code scanning
alerts still block when GitHub serves them; only GitHub's own answer that a private repository has no
code scanning waives the read. What no code here can stop: someone with push access can change a
workflow on a branch, so a production credential stored as a repository secret would be readable by them.
Keep production credentials out of repository secrets.

The web build (`next build`, wherever it runs) type-checks production code and the generated route
types, not tests: `typescript.tsconfigPath` in `apps/web/next.config.ts` names
`apps/web/tsconfig.build.json`, which extends `tsconfig.json` and excludes `*.test.*`, `*.spec.*`,
`__tests__/`, `__fixtures__/`, `__mocks__/`, the app's root `e2e/` and `test/`, and the Vitest and
Playwright configurations. Tests are type-checked by the JS typecheck job, whose
`turbo run typecheck` runs web's `tsc --noEmit` over the whole `tsconfig.json` program; any change
under `apps/web` selects that lane. The split exists because the whole program, about 17,900 files,
keeps about 8.3 GB live, above the build's 8192 MB heap cap, where the build's check aborted on a
GitHub-hosted runner; without tests it is about 12,700 files and 4.4 GB. The typecheck job runs with
a 10240 MB cap (WEB-TYPECHECK-PROGRAM-AT-HEAP-CAP-01), and the pre-push hook runs the same check at
the same cap. `scripts/ci-infrastructure.test.mjs`, run by `pnpm check:ci-guardrails`, fails if the
build config stops extending `tsconfig.json` unchanged or excludes anything but test files; if
`next.config.ts` no longer names it on an uncommented line or turns `ignoreBuildErrors` on; if
web's `typecheck` script or the job's Turbo command stops covering the whole program; or if the
job's cap falls below 10240 or the pre-push hook's differs from it.

What a skip rests on: the lane passed on an ancestor commit, and no path its inputs name changed
since. Two gaps remain, and nothing else covers them:

- **Files a test reads outside its lane's inputs.** `TEST_EXTERNAL_READS` in the scope script lists
  the files outside their packages that the JavaScript test lanes read, and
  `production-deploy-scope.test.mjs` rescans every workspace test
  (`scripts/lib/workspace-test-reads.mjs`) and fails when a read is unlisted. That scan is a lower
  bound: it sees relative imports and string literals naming an existing path, not a path built at
  run time. Contracts and Priority Level 1 tests are not exposed to this gap on `main`, because
  they always run there. Turbo's `--affected` has the same limit inside a lane that does run: it
  selects packages by their own files.
- **A newly published advisory.** The dependency audit in `ci.yml` and the container scans skip
  when their inputs did not change. `ci.yml` and `test-l1.yml` have no schedule. The weekly
  `security-scanning.yml` and `codeql-analysis.yml` runs are not push runs, so they feed neither
  the release gate nor any lane's baseline. They report a new finding but do not turn `main` red.

GitHub's default CodeQL setup must be disabled before the advanced workflow can upload results.

CI and security workflows cancel superseded runs for the same branch. A cancelled lane is not a
green run, so the next push still measures from the lane's last success. Production, staging and
signaling deployment groups serialize deployments without cancelling the active run. Priority tests
run on Linux and use the pnpm cache built into `actions/setup-node`. The standalone Desktop E2E
schedule is weekly.

### Merge queue

While the repository is public. A private repository on the Free plan has no merge queue and no rules: "Who runs what before a merge" replaces them.

`main` merges through GitHub's merge queue (founder approval 2026-12-04; live in the `main-protection`
ruleset since 2026-12-05, read with `gh api`; rule and apply command in `.github/rulesets/README.md`). `ci.yml` runs on `merge_group` and reports `CI complete` on the
group's head commit; no other workflow produces a required check.

- **How it works:** a pull request with a green `CI complete` joins the queue. GitHub builds a
  `gh-readonly-queue/main/...` branch holding `main`, the groups ahead and the pull request, and
  `ci.yml` runs on it. On success `main` advances to the group's merge commit (merge method
  `MERGE`), which gets its usual `push` run. Pull requests no longer need to be up to date with
  `main`. Only `push` runs on `main` count as lane baselines, release-gate passes or deploy
  triggers; every reader filters on the event.
- **Enqueue:** `gh pr merge <number> --auto --merge`, or "Merge when ready" in the web UI.
- **A failed group:** a failing or late `CI complete` (180-minute timeout; successful runs had a
  p95 of 111 minutes) removes that pull request from the queue, and the queue rebuilds the groups
  behind it without it. `main` does not move. Merge group runs never cancel one another.
- **Break glass:** the ruleset is set to `disabled` for the window (the organization's Free plan has
  no `evaluate` mode), which lifts the queue with every other rule; the change merges directly and
  the window is closed and recorded in the incident log as the README describes. Not yet exercised
  with the queue.

Documentation-only pull requests still start no `CI` run, so they get no `CI complete` and cannot
join the queue; they merge through the break-glass window.

**What the queue does not carry.** The whole-repository agent-context indexes are not committed
(decision E39, `docs/decisions/2026-12-04-engineering-decisions.md`): `docs/agent-context/generated/`
is gitignored and rendered on demand, so another merge, an update-branch or a queue group cannot make
a committed copy stale and no pull request needs a regeneration commit. `pnpm check:agent-context-indexes`
renders in memory and fails when the generator breaks, a tracked path is uncovered or the render is
tracked again (`docs/development/troubleshooting.md`).

### Laptop proofs

The owner accepted the laptop as the judge for five test lanes: JS lint, JS typecheck, and the
three JavaScript test lanes (web shards, mobile, shared packages and other apps). For those lanes
only, a passing run on the laptop can replace the CI run of the same commit. Every other lane
ignores proofs: CodeQL, Semgrep and secret scans, dependency audits, container and IaC scans,
repository guards, migrations and RLS, builds and packaging, E2E, and every Rust lane. The Linux
Rust job also runs `cargo deny` advisories, and macOS and Windows cannot be proven from a Mac.

Record a proof on a clean, committed `HEAD`:

```bash
pnpm ci:prove js_test_web   # or js_lint, js_typecheck, js_test_mobile, js_test_rest
git push origin refs/notes/ci-proofs   # before the branch, so CI can read it
git push origin <branch>
```

`pnpm ci:prove` (`scripts/ci-lane-proof.mjs`, through `scripts/dev/heavy-job.sh`) is the only
writer of `refs/notes/ci-proofs`. It reads the lane's job from `ci.yml` at `HEAD` and runs its steps
in order, with the job and step environment, for every matrix entry with base `all`. It refuses any
action, expression or condition it cannot reproduce. The job's Postgres service has to exist
locally, at the address and database (`agiworkforce_test` on `localhost:5432`, with pgvector) and
the user the job's `services` block declares in `ci.yml`, or the steps fail and nothing is written. It writes a note on `HEAD` only when every step exited 0 and the
worktree was clean and unchanged before and after the run.

A note alone proves nothing, because anyone who can push `refs/notes/ci-proofs` could write one,
including any workflow with `contents: write`. So each proof is signed with `ssh-keygen -Y sign` in
the `agi-ci-proof` namespace, over its lane, key, commit, result and time.
`.github/ci-proof-allowed-signers` holds the one accepted public key: the ed25519 key the owner
pushes to GitHub with (fingerprint `SHA256:cGG+qbwLuy4p3iLwmdqptrdLZu+JRlkjlPLjg2mBzHA`).
`pnpm ci:prove` signs with `AGI_CI_PROOF_SIGNING_KEY`, else Git's `user.signingkey`, else
`~/.ssh/id_ed25519`. It refuses to write a proof that the allowed signers file would not verify.
The scope job verifies with `ssh-keygen -Y verify`. On a pull request it reads the allowed signers
from the target branch, so a pull request cannot add its own signer. An unsigned proof, a bad
signature or an unknown signer means the lane runs.

"Re-run all jobs" runs the scope job again. A proof is refused for any lane whose jobs failed or
were cancelled in an earlier attempt of the same run, so a proof pushed after a CI failure cannot
turn that run green. If the earlier attempts cannot be read, no proof is accepted.

The proof's key is a SHA-256 of:

- the lane id
- the git blob id of every file the lane reads (its `CI_LANES` inputs plus the inputs that change
  every lane)
- the job's YAML text and matrix entries
- the lockfile's blob id
- the Node version and the pnpm version pinned in `package.json`

The scope job computes the same key from the checked-out tree and its own Node, then fetches the
notes ref. A lane is skipped only on a main push or a pull request, only when the note is on the
pushed commit (the pull request head on a pull request), names that commit, records a pass, and its
key matches and its signature verifies. The scope job's summary then shows "verified on the laptop at <time>". A missing ref,
missing note, malformed note, key mismatch, bad signature or read error means the lane runs. A Node patch release
on the runner that the laptop does not have yet also means the lane runs. A proof always names the
exact commit being tested, so it cannot turn a lane that failed on `main` into a skip for any other
commit. A lane skipped this way is not a green CI run, so the next push still measures that lane
from its last CI success.

GitHub stores any ref pushed under `refs/notes/`, but `actions/checkout` fetches only branches and
tags. The scope script fetches `+refs/notes/ci-proofs` itself, using the credentials checkout
persisted. There is no branch-push script in this repository, so the notes-before-branch order is
the manual step above.

## Runner usage

Workflow `timeout-minutes` values are per-job safety ceilings. They are not
measured durations or a monthly usage forecast.

| Change class                        | What runs                                                                                                                                                       |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documentation only                  | Each required workflow's scope job, repository guards, migrations and RLS, contracts, Priority Level 1 tests, CodeQL for interpreted languages                  |
| Web change                          | The above plus lint, typecheck, all JavaScript test lanes (mobile and shared-package tests read `apps/web`), build, security scans, web E2E, web container scan |
| Native Desktop, CLI or Rust changes | The documentation row plus the native lanes, security scans, CodeQL Rust, and any test lane whose tests read the changed files                                  |
| Root manifest, lockfile or workflow | Every lane in that workflow, over its whole graph                                                                                                               |
| Weekly schedules                    | Every lane of the scheduled workflows                                                                                                                           |

Use completed runs for the current commit to measure runner time, and GitHub's
billing dashboard to check the account's allowance and budget.

## Required protected configuration

The `production-web` GitHub environment owns:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

Vercel owns the application runtime values pulled by `vercel pull`. Railway and
Fly secrets stay in their existing protected production environments. No
workflow prints secret values.

The `staging-web` GitHub environment owns the staging secrets. No persistent
staging origin or custom domain is required. The tier requires:

- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`: the same Vercel project
  as production. Staging deploys a preview build; production builds its own
  artifact from the same source commit.
- `AGI_STAGING_DATABASE_URL`: the persistent staging database. It is a separate
  Neon database, never a branch of production, because the migrations applied to
  it are the ones not yet applied to production.
- `VERCEL_AUTOMATION_BYPASS_SECRET`: an existing project automation bypass
  secret. The verifier authenticates the fresh deployment lookup before sending
  this secret to that exact HTTPS origin. Missing or invalid credentials block
  staging verification and production promotion.

The workflow requires both process database aliases to equal the protected
`AGI_STAGING_DATABASE_URL` before applying migrations. At least one of
`AGI_DATABASE_URL` and `DATABASE_URL` must be present in pulled preview settings.
Readable values must match the protected secret; empty values and the pinned
Vercel CLI's exact `[SENSITIVE]` marker mean the cloud value is unreadable.
Keep Vercel database variables classified as Secrets. Their inaccessible values
cannot be compared with the protected secret. The build and prebuilt runtime
explicitly receive both aliases from the GitHub secret. A readable conflict or
process mismatch fails before mutation, and a failed migration record prevents a
success verdict.

This binding prevents configuration drift between migrations, the build and the
runtime. Provisioning must independently establish that the staging Neon database
is separate from production; `--target staging` does not check database identity.

Vercel's Preview environment is the staging runtime, and it shares no Stripe,
Clerk, Redis or OpenRouter credential with Production. `apps/web/lib/validate-env.ts` fails
the boot without Clerk keys, Stripe keys and `NEXT_PUBLIC_APP_URL`, and refuses
live Stripe keys in Preview, so Preview carries its own:

- Clerk development-instance keys and Stripe test-mode keys. No price id is
  configured: the app finds each test-mode price by its `agi_*` lookup key, so
  `node scripts/billing/stripe-catalog-sync.mjs` must have been run against the
  test account (`docs/architecture/billing-and-pricing.md`);
- `STRIPE_WEBHOOK_SECRET` and `TOTP_ENCRYPTION_KEY`, generated for Preview;
- the Upstash Redis store `agiworkforce-staging-redis`, connected for Preview
  only, which supplies the `KV_*` and `REDIS_URL` variables;
- `NEXT_PUBLIC_APP_URL`, `https://agiworkforce-staging.vercel.app`. Connector
  OAuth callbacks follow it because `CONNECTOR_OAUTH_REDIRECT_BASE_URL` is unset
  for Preview. The workflow does not alias deployments onto that origin, so it
  serves only a deployment someone aliased there by hand.

`OPENROUTER_API_KEY` is Production only. A `NEXT_PUBLIC_*` value the build
inlines must not be marked Sensitive, because `vercel pull` cannot read a
Sensitive value back.

`.github/rulesets/environments.json` declares the protection every one of these
environments should carry, and `.github/rulesets/README.md` holds the command
that applies it. Until that runs, an environment's secrets are reachable from
any branch through a `workflow_dispatch`.

## Scheduled checks that need credentials

Three scheduled checks measure something only a credential can reach. When the credential is
missing, the job fails: an unmeasured check never concludes `success`. The first error line is
`NOT RUN: <check>. Missing secret(s): <names>. Owner action: <what to do> (<known-flaws ID>)`, and
the step summary repeats it. `scripts/require-ci-secrets.mjs` prints both. A warning on a green run,
which `scripts/lib/ci-prerequisites.mjs` still prints for other checks, reads as a pass everywhere a
conclusion is shown. Scheduled-run notifications go to the person who last changed the schedule.

| Check                                                       | Needs                                                                                                                  | Flaw                                            |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `Rollback Drill` (`rollback-drill.yml`)                     | `production-web-readonly`: `VERCEL_READ_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `AGI_RELEASE_AUDIT_DATABASE_URL` | `CI-ROLLBACK-DRILL-CONFIG-MISSING-01`           |
| `Environment Drift`, production reconcile (`env-drift.yml`) | `production-web-readonly`: `VERCEL_READ_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`; optional `PAGER_WEBHOOK_URL`     | `CI-ENV-DRIFT-UNREVIEWED-CREDENTIAL-MISSING-01` |
| `AI output quality evals`, live model quality (`evals.yml`) | repository secret `ANTHROPIC_API_KEY`, funded                                                                          | `CI-LIVE-EVAL-CREDENTIAL-MISSING-01`            |

The rollback drill has its own workflow, schedule and run conclusion, so its red cannot hide the
logical restore drill in `Recovery Drills` (`db-restore-drill.yml`), which needs no credential.
Each job sets its secrets on the steps that read them, never on the job, so the dependency install
and the self-tests run without them.

Neither job uses `production-web`. Its deploy token waits for a reviewer, and a scheduled job
waiting there is cancelled by the next scheduled run: `Environment Drift` last reconciled production
on 2026-10-13. `production-web-readonly` is the environment for unattended production checks. The
reconcile only reads Vercel. The drill reads Vercel and appends one `rollback_drill` event to the
production release audit trail through `public.append_release_event`; it changes nothing else.

### Setting up `production-web-readonly`

Do these steps in order. A job that names an environment which does not exist makes GitHub create
it with no protection and no secrets, so step 1 runs before the workflows that name it merge.

1. **Protection, before any secret.** Create the environment with no reviewer, add the single
   deployment branch policy `main`, and verify it, using the `gh api` commands in
   `audit/decisions/founder-actions.md`, "[CI] Reviewer-free read-only production environment for
   the drift check and rollback drill", step 1. That entry is the one place the setup commands
   live. Do not run the "Apply environment protection" walk in `.github/rulesets/README.md` for
   this: it rewrites protection on every environment `environments.json` lists, the release
   environments included. Add no secret until the check there prints exactly one policy, `main`, of
   type `branch`.

2. **`VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`** are the same identifiers `production-web` holds.

3. **`VERCEL_READ_TOKEN` cannot deploy or change anything.** Vercel tokens carry no read-only scope
   (a project-scoped token reads and writes its project), so read-only comes from the account: a
   token of a Vercel account whose only team role is Pro Viewer, scoped to the production project,
   with an expiry. The founder's own token, a copy of `production-web`'s `VERCEL_TOKEN`, or a token
   of an Owner, Member or Developer is never stored here, because it would put a production write
   behind no reviewer.

   A role that can see a project's variables can read every Config value; only Secret values are
   write-only after saving (Vercel, "Environment variables"). So the precondition is that every
   production credential is a Secret in Vercel. A Config value such as a `NEXT_PUBLIC_*` the build
   inlines is public anyway and may stay readable. Changing a variable's type applies only to new
   deployments, so redeploy after one changes.

   Before storing the token, run this acceptance test. It reads the candidate token without echoing
   it, asks both Vercel paths that can return a value (`GET /v10/projects/<id>/env?decrypt=true`
   and `GET /v1/projects/<id>/env/<envId>`), keeps every value in memory, and prints only each
   production variable's name, its type and whether a value came back (`true`, `false`, or
   `unknown` when the second path answered with anything but 200, 403 or 404). It never prints a
   value.

   ```bash
   read -rs AGI_CANDIDATE_VERCEL_TOKEN && export AGI_CANDIDATE_VERCEL_TOKEN
   VERCEL_ORG_ID='<team id>' VERCEL_PROJECT_ID='<project id>' node --input-type=module -e '
   const { AGI_CANDIDATE_VERCEL_TOKEN: token, VERCEL_ORG_ID: team, VERCEL_PROJECT_ID: project } = process.env;
   const get = (path) =>
     fetch(`https://api.vercel.com${path}${path.includes("?") ? "&" : "?"}teamId=${team}`, {
       headers: { Authorization: `Bearer ${token}` },
     });
   const list = await get(`/v10/projects/${project}/env?decrypt=true`);
   console.log(`list: HTTP ${list.status}`);
   if (!list.ok) process.exit(1);
   const body = await list.json();
   if (body.pagination?.next) console.log("list: more than one page, so this result is incomplete");
   const readable = (entry, type) =>
     typeof entry.value === "string" && entry.value !== "" && (entry.decrypted !== false || type === "plain");
   for (const env of (body.envs ?? [body]).filter((e) => [e.target].flat().includes("production"))) {
     const one = await get(`/v1/projects/${project}/env/${env.id}`);
     const answered = one.status === 200 || one.status === 403 || one.status === 404;
     const detail = one.status === 200 ? await one.json() : {};
     const result = readable(env, env.type) || readable(detail, env.type);
     console.log(`${env.key} ${env.type} readable=${result ? true : answered ? false : "unknown"}`);
   }
   '
   unset AGI_CANDIDATE_VERCEL_TOKEN
   ```

   Store the token only when the list line reads `HTTP 200`, no line reads `readable=unknown`, and
   every `readable=true` line names a value meant to be public. If a credential reads `readable=true`, make it a Secret in Vercel,
   redeploy, and run the test again before storing anything. As of 2026-12-04 this test has not been
   run against a real token.

4. **`AGI_RELEASE_AUDIT_DATABASE_URL`: do not create a role or store any URL yet.**
   `public.append_release_event` (`apps/web/db/neon/0263_release_audit_trail.sql`) runs with the
   caller's rights, so any role that can call it can also insert arbitrary rows into
   `public.release_events` directly. A role made in the Neon console, CLI or API is also a member of
   `neon_superuser`. The credential becomes safe only after a migration makes the function
   `SECURITY DEFINER` with a pinned `search_path`, revokes `EXECUTE` from `PUBLIC`, and grants only
   `EXECUTE` to a group role with no table privileges. Once that migration is applied, the login role
   is created with SQL as a member of that group, never through the Neon console, CLI or API. Until
   then the rollback drill fails at its credential step every week with the NOT RUN line; that red
   is intended and tracked as `CI-ROLLBACK-DRILL-CONFIG-MISSING-01`. The production owner URL that
   `production-web` holds as `AGI_DATABASE_URL` is never stored here.

5. **`PAGER_WEBHOOK_URL` is an optional secret of `production-web-readonly`**, read only by the
   drift reconcile (the production deploy job reads the same name from `production-web`). With it, a drift also pages;
   without it, a drift fails the reconcile run, which notifies the person who last changed the
   schedule. No pager vendor exists yet (`audit/blockers/32-incident-response-open-gaps.md`), so it
   stays unset until one does. The preflight does not require it.

Until steps 1 to 3 are done, both jobs fail at their credential step, before measuring anything,
with the NOT RUN line; the rollback drill stays red after them until step 4 is possible.

## The improvement runner workflow

`improvement-runner.yml` serves the worker of the product improvement engine. The worker's settings, secrets and
limits are in `tools/improvement-runner/README.md`. Neither of its two jobs is part of `CI complete`.

- **`verify`** runs `pnpm test:improvement-runner` on a pull request and on a push to `main`, when the runner, its
  contract (`packages/contracts/cloud-contracts/src/improvement*.ts`) or the workflow changed. No lane of `ci.yml`
  runs those tests, and a red result does not stop a merge, because only `CI complete` is required.
- **`work`** is the worker. Its schedule is twice an hour, and a scheduled run is skipped until the repository
  variable `IMPROVEMENT_RUNNER` is `on`. A run started by hand does not look at that variable. The job uses the GitHub
  environment `improvement-runner`, which `.github/rulesets/environments.json` does not list, so it is
  created and protected by hand, before the first run.

## CLI release pipeline

`release-cli.yml` builds the `agi` CLI on a `v-cli-<semver>` tag equal to the version in
`apps/cli/Cargo.toml`: it validates, builds six archives and smokes three. It holds no key.
`scripts/release/publish-cli-local.sh` on the owner's Mac signs and publishes them, and starts the workflow's
`attest` job for the Sigstore signature, which waits for one approval in `cli-release`. A manual run
without a manifest builds and smokes only. The procedure is `docs/runbooks/cli-release.md`.

Release files reach people through one address, `apps/web/lib/releases/downloads.json`: our own store on
Cloudflare since 2026-12-30, live with the next website deploy. AGI Desktop and the CLI are put there from the Mac (`docs/runbooks/private-repository.md`);
`publish-downloads.yml` does it for the retained Tauri workflows, which are off. The Sigstore signature does not
depend on visibility: `cosign` signs with the public Sigstore instance, and the certificate still names
this repository, the workflow and the tag. GitHub's own artifact attestations need Enterprise in a
private repository; no installer reads them.

State on 2026-12-05: `v-cli-0.0.1` was published on 2026-11-21 and is the only release;
`apps/cli/Cargo.toml` is at 0.0.11 with no tag, so 0.0.11 is next. Tagging and approving are founder
actions. The web deploy that serves `install.sh` must match the tagged commit's pinned key before
the tag is pushed (runbook step 7). Blocker: `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`.

## Open recovery gaps

Recovery is documented, not yet proven to a published objective. The gaps are recorded in
`audit/blockers/31-database-backup-restore-open-gaps.md`,
`audit/blockers/32-incident-response-open-gaps.md`,
`audit/blockers/33-release-rollback-open-gaps.md` and
`audit/blockers/34-business-continuity-open-gaps.md`; the summary is in
`docs/architecture/release-architecture.md`, section 14. Most gaps need a founder action or
a provisioned account; blocker 32 says none of its gaps can be closed by a commit, and
blocker 31's missing restore-replay assertion in CI is code work.

## Local fast gate

`.husky/pre-push` delegates to `scripts/prepush-clean-worktree.sh`, which judges
the commits being pushed rather than the shared working tree. It creates a
detached linked worktree of `HEAD` under a temp directory
(`AGI_PREPUSH_WORKTREE_PARENT` to override, default
`${TMPDIR:-/tmp}/agi-prepush-worktree`), verifies the source and candidate
workspace manifests and lockfile, then mirrors installed dependencies into
candidate-local directories. External package files retain their installed
bytes and executable modes; workspace aliases and generated binary paths
resolve inside the candidate. Absolute or out-of-inventory dependency links
fail closed. Each candidate owns its Cargo target directory. It runs the
guard chain there, then lint and the type check for the packages that differ
from `origin/main` (every package when that ref is absent), then removes the
worktree on every exit path. The task cache for that last step lives beside the
candidates in `turbo-cache`, so a second push re-runs only what changed. A guard that reads `git ls-files -co
--exclude-standard` (AGENTS.md §12) sees only what is in `HEAD`, so an
uncommitted or untracked file elsewhere in the shared tree can no longer block
someone else's push; CI enforces the same chain against the same commits.

The chain, static and diff commands are overridable
(`AGI_PREPUSH_CHAIN_CMD`, `AGI_PREPUSH_STATIC_CMD`, `AGI_PREPUSH_DIFF_CMD`) for testing; the real
hook runs the defaults (the diff check covers the range from the upstream, or `HEAD~1`, to the
candidate):

```bash
pnpm check:llm-operability
pnpm exec turbo run lint typecheck --affected --concurrency=2
git diff --check <upstream>
```

### Remote job runner (E2B)

`pnpm remote:verify` runs the Linux CI lanes of one commit in parallel E2B sandboxes (billed by E2B,
not free) before a push, and `scripts/dev/remote-job.sh <command>` runs one heavy command of your own there, so the
laptop stays free ([`remote-jobs.md`](./remote-jobs.md) owns the procedure, limits and key
handling). The runner reads `ci.yml`, `test-l1.yml` and `repo-operability.yml` from the tested
commit, so the lanes are the workflows themselves. It is a mirror run: it
replaces neither GitHub's required check nor `pnpm checks`, writes no lane baseline and gates no deploy, and macOS, Windows and
GUI lanes stay on GitHub (`pnpm remote:list` prints which). Only committed objects reach a sandbox
(plus, for `remote-job.sh`, uncommitted changes to tracked files); `.env*` and ignored files never
do. A spend allowance applies: an agent runs it only when its brief names the run
(`.agents/skills/agent-workforce/SKILL.md`, section 3).

`AGI_PREPUSH_ON_TREE=1` restores the previous behavior, running the same checks directly against
the working tree (there the last step is `git diff --check` and `git diff --cached --check`). `SKIP_PRE_PUSH=1` remains an
emergency-only escape hatch and must be disclosed in the pull request or
handoff.
