# Infrastructure

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

Where AGI Workforce runs. This page owns two facts that other documents point at: **which home serves
production today**, and **which environments exist**, with what they are for, what data they hold and who may
reach them. It also shows the network for today's home and for the decided next one.

It does not own these, and links to them instead:

- What the programs are and who calls whom: [`services-and-dependencies.md`](services-and-dependencies.md).
- How a version reaches production, and what is switched off: [`release-architecture.md`](release-architecture.md).
- Setting up the Mac Studio, every port, every company, every setting: `docs/MAC_STUDIO_SETUP.md`.
- What to do when a vendor is down: `docs/runbooks/provider-outage.md`.
- How a vendor is replaced: `docs/runbooks/vendor-migration.md`.
- Which data each company receives: `docs/compliance/vendor-register.md`.

## Where production runs today

This table is the only place that states it. When the switch happens, change the table first; the
runbooks that say "see where production runs today" then stay true.

| Question                                    | Answer on 2026-12-26                                                                                                                                                                 | How to read it again                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which home serves production?               | **Vercel and Neon.** The Mac Studio is decided and prepared, not done                                                                                                                | This table                                                                                                                                                    |
| Which version is served?                    | The merge of pull request 732 (2026-12-21)                                                                                                                                           | `GET https://agiworkforce.com/api/version`                                                                                                                    |
| How far is its database migrated?           | Through 0486. 0487 and later are on `main` and not applied                                                                                                                           | `scripts/config/production-migrations-applied.json`                                                                                                           |
| Is the database answering?                  | **No.** It is recorded as paused until about 2027-01-01, because the month's allowance at Neon is used up. `/api/health` answered 503 that day and named the database as unavailable | `GET https://agiworkforce.com/api/health`; `docs/work/mac-studio-first-run.md`                                                                                |
| What else fails?                            | Stripe also reads unhealthy. Its check asks only Stripe, so the paused database does not explain it. The cause that day is not known                                                 | `docs/runbooks/incident-response.md`, `stripe: unhealthy`; `audit/decisions/founder-actions.md`, "[Billing / Stripe] Price behind the failing payments check" |
| Can `main` be deployed there as production? | Not as it is. A production build on Vercel stops while the legal pages describe our own server as the home                                                                           | [`release-architecture.md`](release-architecture.md), section 12, "When the build stops at the legal pages"                                                   |
| Does anything deploy by itself?             | No. `git.deploymentEnabled` is `false` in `vercel.json`, and the production, staging and relay deploy workflows are disabled by hand on GitHub                                       | `gh workflow list --all`                                                                                                                                      |

What this means for you: public pages answer, and work that needs an account cannot be expected to. Before
the switch, use the Vercel and Neon steps in every runbook. The Mac commands (`live.sh ...`) act on a machine
that holds nothing yet.

The move is decided in `docs/decisions/2026-12-25-zero-infrastructure-cost.md` (D-2026-12-25-02), with the date
2027-01-01. Nothing in it has run on a Mac.

## The environments

| Environment         | Status on 2026-12-26                                                                                    | What it is for                                                     | Database and accounts                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Local               | In use                                                                                                  | Writing and trying code                                            | Postgres on the same computer (`docker-compose.yml` or Homebrew), seeded test accounts, test keys |
| CI on GitHub        | In use, on GitHub's machines                                                                            | The checks a pull request must pass                                | A new, empty Postgres in a container for each job that needs one                                  |
| Coding container    | In use, optional                                                                                        | A coding agent works in a temporary Linux container in the cloud   | None of ours. It never holds production settings and never serves the product                     |
| Remote checks       | In use, optional                                                                                        | The Linux checks of one commit in E2B sandboxes, before a push     | The same as CI                                                                                    |
| Preview             | On request, made by hand. A pull request does **not** get one                                           | Looking at one build on the internet                               | Vercel's Preview settings: a staging database, test-mode Stripe, a development Clerk instance     |
| Staging             | Switched off: the workflow is disabled. How far its database is migrated was not read                   | Proving a commit and its migrations on kept data before production | A database of its own at Neon, never a copy of production; the same accounts as Preview           |
| Production (hosted) | Live, with its database paused                                                                          | Customers                                                          | Neon, Upstash, R2, live Stripe, production Clerk                                                  |
| Production (Mac)    | Prepared, not done                                                                                      | Customers, after the switch                                        | Postgres and Redis on the same machine; R2, Clerk and Stripe unchanged                            |
| Rented server       | Prepared as a way out, not rented                                                                       | Customers, if the Mac is not enough                                | The same containers as the Mac                                                                    |
| Artifact address    | Live, served by Vercel (its `server` header, read 2026-12-26). It moves to Cloudflare before the switch | Showing model-written pages away from the signed-in session        | None. It is one static page                                                                       |

| Environment         | Who may reach it                                                                                      | How a version gets there                                                                                                           | More                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Local               | You                                                                                                   | You start it                                                                                                                       | `knowledge-base/60-engineering/development-setup.md`, `docs/development/local-test-accounts.md` |
| CI on GitHub        | Nobody signs in to it; logs are public while the repository is public                                 | Every pull request that changes more than documents, each merge queue group, every push to `main`                                  | `docs/development/ci-and-deploys.md`                                                            |
| Coding container    | The person whose session it is                                                                        | It clones the repository                                                                                                           | `docs/development/agent-workflow.md`                                                            |
| Remote checks       | The person who holds the E2B key                                                                      | `pnpm remote:verify`                                                                                                               | `docs/development/remote-jobs.md`                                                               |
| Preview             | Members of the Vercel team; Vercel asks strangers to sign in                                          | The pinned Vercel CLI, without the production flag                                                                                 | `docs/development/ci-and-deploys.md`, "Required protected configuration"                        |
| Staging             | The same as Preview                                                                                   | `.github/workflows/deploy-staging.yml`, when enabled                                                                               | `docs/development/ci-and-deploys.md`, "Staging tier"                                            |
| Production (hosted) | Everyone, through the website. Its consoles: the founder. Customer data: only under an approved grant | By hand, only when the founder asks: [`release-architecture.md`](release-architecture.md), section 12                              | `docs/runbooks/release-rollback.md`, `docs/runbooks/break-glass-production-access.md`           |
| Production (Mac)    | Everyone, through Cloudflare. The machine: the founder, in a Mac account no agent signs in to         | `live.sh migrate <commit>`, then `live.sh update <commit>`                                                                         | `docs/MAC_STUDIO_SETUP.md`, `docs/runbooks/self-host.md`                                        |
| Rented server       | The same, with sign-in by key only                                                                    | The same commands with `AGI_HOME=server`                                                                                           | `docs/runbooks/self-host.md`, "Moving to a rented server"                                       |
| Artifact address    | Every browser that shows an artifact                                                                  | By hand: its job is in the disabled deploy workflow ([`release-architecture.md`](release-architecture.md), "The artifact address") | `docs/runbooks/artifact-sandbox-cloudflare.md`                                                  |

Two more places run on a person's own device and are not ours: a local model, and the CLI's own programs. They
hold that person's data, and no environment above can reach it.

### How the code knows where it is

`packages/platform/utils/src/deploymentEnvironment.ts` is the one owner of the answer. On Vercel it reads
`VERCEL_ENV`, and a claim to be production counts only beside `VERCEL_REGION`, which exists only in a running
deployment. Off Vercel it reads `AGI_DEPLOY_ENV`, which the self-hosted container sets. `NODE_ENV=production`
never makes a process production, because a compiled build on a laptop sets it too.

Three rules follow, and each is code:

- A development or test process may open only a database on the same computer.
  `packages/platform/data-layer/src/environment-isolation.ts` refuses any other address, unless
  `AGI_ALLOW_REMOTE_DATABASE` holds a whole sentence that says so. It was written after a local server twice worked
  on shared rows. A file made by `vercel pull` does not lift the rule: a Vercel preview or production needs the
  region that only a running function has, and a build needs `CI`. Both read the host the
  driver will use, so a `host` in the address counts too. The Remote Control relay refuses a remote database on
  a machine that is not a proven deployment (`services/signaling-server/src/database-isolation.ts`; a Fly machine,
  a Railway deployment or `AGI_DEPLOY_ENV` proves one). It checks no database role and no database setting.
- A deployed process checks its settings at start (`apps/web/lib/validate-env.ts`) and does not start without the
  core ones. Preview refuses live Stripe keys.
- `apps/web/lib/server/hosting.ts` answers which commit, region and deployment this is, on any host. New code
  asks it and never reads a Vercel variable directly.

## The network today

```mermaid
flowchart TB
  person["People and clients"] --> dns["Domain names, at Cloudflare DNS"]
  dns --> vercel["Vercel: web application, API, scheduled jobs"]
  dns --> box["Artifact address: one static page"]
  vercel --> neon[("Neon: Postgres")]
  vercel --> upstash[("Upstash: key-value store")]
  vercel --> r2[("Cloudflare R2: files")]
  person -->|"signed address"| r2
  vercel --> vendors["Clerk, Stripe, Resend, E2B, search, model providers"]
  callers["Stripe, GitHub, Slack, Google"] -->|"webhooks"| dns
```

| Part            | Today                                                                                                                | Reached through                                        | Limits to know                                                                                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Names           | The domain's name servers are Cloudflare's. The records point the website at Vercel                                  | ---                                                    | The relay's name did not answer when last tried, on 2026-12-12                                                                                                        |
| Web and API     | One Next.js application. No region is set in `vercel.json`; `/api/version` named `iad1` on 2026-12-26                | `apps/web`                                             | Each route's `maxDuration`; a request body limit on Vercel, so files go straight to storage                                                                           |
| Scheduled jobs  | Vercel calls the routes in `vercel.json`, `crons`                                                                    | `apps/web/lib/server/cron-auth.ts`                     | A missed run is lost, and a failed run is not tried again ([`background-work-and-events.md`](background-work-and-events.md), `INFRA-SCHEDULED-JOB-FAILURE-UNSEEN-01`) |
| Database        | Neon, in the United States                                                                                           | `packages/platform/data-layer`                         | A monthly allowance; a history window for recovery (`docs/runbooks/database-backup-restore.md`)                                                                       |
| Key-value store | Upstash: request limits, turn slots, short caches                                                                    | `packages/platform/key-value`                          | A request allowance. When it is used up, limits are counted less strictly and the health check fails (`docs/runbooks/provider-outage.md`)                             |
| Files           | Cloudflare R2: a private bucket for uploads and generated files, a public one for profile pictures and older objects | `packages/platform/object-storage`                     | No copy exists until the backup bucket is configured (blocker 31); from then on of every stored file, older ones included                                             |
| Identity        | Clerk                                                                                                                | `packages/platform/identity`                           | Reached over the internet from every home                                                                                                                             |
| Mail            | Resend. `/api/health` reported `email` as "not configured" on 2026-12-26: a key or a sender address is missing       | `apps/web/lib/support/handoff/resend-client.ts`        | Without the key no mail leaves, alerts included (`docs/runbooks/incident-response.md`)                                                                                |
| Sandboxes       | E2B, for code a person or an agent runs                                                                              | `apps/web/lib/e2b`                                     | A ceiling on sandboxes at the same time, set by the vendor's plan                                                                                                     |
| Relay, scanner  | Coming soon, and not deployed                                                                                        | `services/signaling-server`, `services/upload-scanner` | Whether an old relay instance still runs at a vendor is not known here                                                                                                |

New code reaches each of these through the place named above. The database, the key-value store and the files change
vendor by settings; identity, mail, payments and sandboxes need code first (`docs/runbooks/vendor-migration.md`). Older
code that still calls a vendor directly is CAP-069 in `audit/registers/capability-gaps.csv`.

## The network after the switch

```mermaid
flowchart TB
  person["People and clients"] --> cf["Cloudflare: names, firewall, tunnel"]
  subgraph mac["Mac Studio, one encrypted machine"]
    subgraph vm["Linux virtual machine"]
      tunnel["cloudflared, calls out only"] --> gateway["Gateway"]
      gateway --> web["Web application and API"]
      gateway --> relay["Relay, when switched on"]
      timer["Scheduler"] --> web
      web --> pg[("Postgres")]
      web --> redis[("Redis")]
      relay --> pg
    end
  end
  cf --> tunnel
  web --> r2[("Cloudflare R2: files")]
  pg -->|"encrypted copy each night"| backup[("Cloudflare R2: backups")]
  web --> vendors["Clerk, Stripe, Resend, E2B, search, model providers"]
  callers["Stripe, GitHub, Slack, Google"] -->|"webhooks"| cf
  person -->|"signed address"| r2
```

What changes: Vercel, Neon and Upstash are replaced by containers on one machine
(`infrastructure/self-host/compose.yaml`). No port of the machine is open; the tunnel calls out to Cloudflare. The
database and the cache sit on inner networks without internet, one for each group of programs that talk. What does not change: the addresses, R2, Clerk,
Stripe, Resend, E2B, the model providers, and the code.

What becomes weaker is written down in `docs/runbooks/self-host.md`, "What is weaker than today": one
machine in one place, up to one day of data lost in a bad failure, and a start after a power cut that waits for a
password.

## The switch, in order

`docs/MAC_STUDIO_SETUP.md` owns the steps and says who does each. In short:

1. Prepare the Mac, the tools, Cloudflare and the settings (steps 1 to 6). Nothing live changes.
2. Build the first version on the Mac; it stops at "the database is empty" (step 7).
3. When Neon answers again: copy the data, compare it, bring it to the version's migrations (step 8).
4. Read the legal pages that describe the new home (step 9). The versions on `main` already describe it, and the version
   started in step 11 brings them. They must not go live while production is still on Vercel: `docs/compliance/policy-versions.json`
   says so for each page, and a production build on Vercel stops while they are there
   (`apps/web/scripts/check-hosting-disclosure.mjs`). The build on the Mac does not.
5. Prove the machine, a restart, its backup and the outside alarm (step 10).
6. Switch: stop Vercel's scheduled jobs and pause the project there, copy the database again, bring it to the version's migrations again, start the version,
   give the names to the tunnel one by one, start the scheduled jobs (step 11). Two homes must never run the scheduled jobs at once;
   both would send mail and charge cards.
7. On the next quiet day, restart the machine once with live data (step 12). Keep Vercel and Neon for two calm weeks as the way back.

If the move comes before the next hosted release, 0487 and later run on the Mac's copy with `live.sh migrate`, not on Neon.

Every `live.sh` command is typed by the founder in the AGI Server account; no agent signs in there.

**After the switch, change these the same day:** the first table on this page; the "Where production runs today"
line in each runbook that has one; `knowledge-base/60-engineering/deployment.md`; and the monthly vendor bills
(`docs/runbooks/infrastructure-cost-allocation.md`). Many other pages name today's home in passing. Find them with this
command, and read each hit, because some describe the way back and stay true:

```sh
grep -rlE "Vercel and Neon|on Neon|on Vercel" docs knowledge-base audit .claude --include=*.md
```

**The way back** is `docs/runbooks/self-host.md`, "Going back to Vercel". It works while the Vercel and Neon
projects exist. A new production build on Vercel stops until the legal pages name Vercel and Neon again
([`release-architecture.md`](release-architecture.md), section 12), so change them before that deploy.

## Secrets, by place

Names and purposes are in `apps/web/.env.example`; no value belongs in the repository.

| Place                            | Where its secrets live                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Local                            | `apps/*/.env.local`, ignored by Git, test keys only                                                                                                                      |
| CI and releases                  | GitHub environments and secrets. In a private repository on the Free plan the environment ones stop working (`docs/runbooks/private-repository.md`)                      |
| Improvement runner, switched off | The GitHub environment `improvement-runner`, with the same limit as the row above; or, on a Mac, a file only its account can read (`tools/improvement-runner/README.md`) |
| Production (hosted)              | Vercel's Production settings                                                                                                                                             |
| Production (Mac)                 | One file for each reader on the virtual machine; signing and backup keys in the Mac's keychain (`docs/MAC_STUDIO_SETUP.md`, "Making the repository private")             |

How secrets are encrypted, rotated and recovered is `docs/security/security.md` and
`docs/security/secrets-and-encryption.md`.

## What fails, and who notices

| Failure                                    | What people see                                                          | Who tells us                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The whole home is down (host, Mac, tunnel) | No page at all                                                           | Only a monitor outside. None is set up (`INFRA-58`)                                                                                                                                                                                                                                                     |
| The database is down                       | Public pages answer; signed-in work fails                                | `/api/cron/health-probe`, if its mail can leave                                                                                                                                                                                                                                                         |
| The key-value store is down                | Chat refuses, because request limits fail closed                         | The same                                                                                                                                                                                                                                                                                                |
| One vendor is down                         | One capability refuses or narrows                                        | The same for Stripe, Clerk and chat routes; for the others, a failing request (`docs/runbooks/provider-outage.md`). When our account with a model provider has no credit left or its key is refused, we get a separate mail (`apps/web/lib/server/incident/provider-account.ts`; on main, not deployed) |
| An allowance runs out                      | Close to an outage of that vendor, until somebody pays or the month ends | The same. This has stopped the database and the key-value store before                                                                                                                                                                                                                                  |

## Known gaps

- No one outside our own deployment watches it: `INFRA-58` in `audit/registers/known-flaws.md`, blocker 32.
- No recovery point or recovery time is promised or measured: blocker 34.
- Staging has not been a gate for production since its workflow was disabled, so a migration meets kept data for the
  first time in production.
- Capacity is unmeasured in every home: `docs/runbooks/capacity-and-load-testing.md`.
- Vendor consoles were not read for this page. The plan, region and limits of each account are known only there.

## How it is tested

| What                                                                             | Test or command                                                                                                                     |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Settings, going live, going back, backups and deleted accounts, on Linux         | `infrastructure/self-host/self-host.test.mjs`, `infrastructure/self-host/recovery.test.mjs`, `infrastructure/self-host/db.test.mjs` |
| A production build on Vercel stops while the legal pages describe our own server | `apps/web/scripts/__tests__/hosting-disclosure.test.ts`                                                                             |
| The scheduler                                                                    | `infrastructure/self-host/scheduler.test.mjs`                                                                                       |
| The web application runs outside Vercel                                          | `.github/workflows/web-container-drill.yml`, weekly (`docs/runbooks/web-container-portability-drill.md`)                            |
| Every port and company in the code is in the setup guide                         | `pnpm check:service-inventory`                                                                                                      |
| Every setting the code reads is explained                                        | `pnpm check:env-contract`                                                                                                           |

What only a real Mac can prove is listed in `docs/MAC_STUDIO_SETUP.md`, "First run on the Mac must confirm".
