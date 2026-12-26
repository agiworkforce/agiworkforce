# Post-launch maintenance

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The recurring work that keeps the product current after the public Free launch: what runs on its
own, what a person or agent has to do on a calendar, and who owns each. It does not restate the
procedures; each row points at the runbook, guard or workflow that already owns the work. The Free
launch has not happened yet; the weekly rows are worth doing now.

**Where production runs today:** on Vercel and Neon, read 2026-12-26
(`docs/architecture/infrastructure.md`, "Where production runs today"). Rows marked "after the move" begin when
the product runs on our own machine.

Two rules from `AGENTS.md` hold for every row. An agent "never deploys, applies a production
migration, mutates customer data, spends money, messages anyone or takes another irreversible
external action unless the owner asks for it in the current request" (section 6), and new recurring
cost or a purchase goes to the founder with the cheaper option (section 10). Cost and margin figures never enter this public
repository (D-2026-12-02-18 in `docs/decisions/2026-12-02-founder-decisions.md`); cost reviews write
their numbers to the private business archive and record only that the review happened.

## Not done or not verified

- Only two calendar rows remind anyone on their own: the free quota renewals (the
  `remind-free-quota-renewal` cron, `docs/runbooks/free-quota-models.md`, "Reminders") and the
  trust ledger review, which fails `check:trust-claims` in CI once a row is older than its cadence.
  Every other row is read only in the weekly triage. Whether any calendar review ran before launch
  is unknown.
- Four scheduled jobs fail, read with `gh run list --event schedule` on 2026-12-26: `Environment
Drift` on every run since at least 2026-12-16 (known-flaws
  CI-ENV-DRIFT-UNREVIEWED-CREDENTIAL-MISSING-01), and in the last Monday run, 2026-12-21,
  `Rollback Drill` (CI-ROLLBACK-DRILL-CONFIG-MISSING-01), `Model Probe` and the AI output quality
  evals. The causes of the last two were not investigated here. The restore drill, the Rust checks and
  `Security scanning` passed that day.
- `Deploy Production Surfaces` is disabled, so its daily check of which commit production serves
  does not run (`docs/development/ci-and-deploys.md`, Current state).
- No external uptime monitor exists; every in-deployment detector fails with the deployment
  (known-flaws INFRA-58).

## Owners

Roles follow the `Owner:` lines of the runbooks and records each row points to.

| Role                   | Covers                                                                                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Platform lead          | Scheduled-run triage, dependencies, models, drills, incidents, cron schedules, key rotation, free quota console check, this page; CLI, desktop, Chrome and VS Code release runbooks |
| Founder                | Every deploy, publish, purchase and recurring-cost change; cost review; free quota terms review; mobile store release runbook                                                       |
| Legal/compliance       | Legal pages, provider and store policy reviews                                                                                                                                      |
| Repository maintainers | Documentation freshness, deprecations                                                                                                                                               |
| Owner named per row    | Trust ledger review (`docs/compliance/trust-claims.json`)                                                                                                                           |

## What runs on its own

Times are UTC, read from each workflow's `schedule` on 2026-12-26.

| Job                                                 | When          | What it checks                                                |
| --------------------------------------------------- | ------------- | ------------------------------------------------------------- |
| `.github/dependabot.yml`                            | Monday        | Version updates for Actions, Cargo, npm and the scanner image |
| `.github/workflows/codeql-analysis.yml`             | Monday 05:17  | CodeQL over Actions, JavaScript and TypeScript, and Ruby      |
| `.github/workflows/codeql.yml`                      | Monday 04:17  | Rust security checks                                          |
| `.github/workflows/security-scanning.yml`           | Monday 03:17  | Infrastructure config, container images and the running app   |
| `.github/workflows/model-probe.yml`                 | Monday 06:17  | Every registered model still answers; the staged-release gate |
| `.github/workflows/evals.yml`                       | Monday 05:40  | AI output quality gates                                       |
| `.github/workflows/db-restore-drill.yml`            | Monday 05:13  | Host-neutral logical restore of a seeded database             |
| `.github/workflows/rollback-drill.yml`              | Monday 05:43  | The deployment production would roll back to resolves         |
| `.github/workflows/web-container-drill.yml`         | Tuesday 04:27 | The web app runs outside its host                             |
| `.github/workflows/cross-version-compatibility.yml` | Monday 06:00  | Recorded cross-version and cross-surface pairs                |
| `.github/workflows/e2e-tests.yml`                   | Monday 02:00  | Desktop end-to-end projects only                              |
| `.github/workflows/guardian.yml`                    | Daily 03:17   | Deterministic repository review                               |
| `.github/workflows/clerk-bot-protection.yml`        | Daily 07:17   | Sign-up bot protection is still on                            |
| `.github/workflows/env-drift.yml`                   | Every 6 hours | Production settings match the environment contract            |

The product's own crons, including `health-probe`, `evaluate-slo-burn`, `evaluate-model-rollout`,
`replicate-object-backups`, `remind-free-quota-renewal` and `allocate-infrastructure-costs`, are
scheduled in `vercel.json`; read the cadence there. Several run at reduced pre-launch cadences that
the launch-day checklist restores (`docs/runbooks/pre-launch-cost-posture.md`, "The 20 jobs").

On every pull request, `pnpm check:llm-operability` in CI runs, among others,
`check:doc-freshness`, `check:runbook-commands`, `check:dr-recovery-table`,
`check:vercel-cost-loops`, `check:licenses`, `check:log-redaction`, `check:env-contract` and
`check:policy-versions` (through `check:guard-inventory`). CI also runs `pnpm audit` at the
critical and high levels and Semgrep (`.github/workflows/ci.yml`), and
`pnpm sync:models:check`.

## Calendar

| Cadence                                | Work                                       | Owner                       |
| -------------------------------------- | ------------------------------------------ | --------------------------- |
| Weekly, Monday                         | Scheduled-run triage, dependency updates   | Platform lead               |
| Weekly, Monday                         | Model probe and catalog review             | Platform lead               |
| Weekly; daily once people pay          | Provider accounts and routing health       | Platform lead; Founder pays |
| Weekly                                 | Security panel in the staff console        | Platform lead               |
| Every 30 days, while free quota serves | Free quota console check                   | Platform lead               |
| Before each terms review expiry        | Free quota terms review renewal            | Founder                     |
| Every 90 days per row                  | Trust ledger review                        | Owner named in the row      |
| Per incident                           | Postmortem and follow-ups                  | Platform lead               |
| Monthly                                | Incident follow-up review                  | Platform lead               |
| Monthly, before the 5th, 06:00 UTC     | Record last month's vendor invoices        | Founder                     |
| Monthly, by the 10th                   | Finance routine and cost review            | Founder                     |
| Monthly                                | Documentation index pass, deprecations due | Repository maintainers      |
| Weekly, on the Mac                     | `live.sh check`                            | Founder                     |
| Monthly, on the Mac                    | Mac day                                    | Founder                     |
| Yearly, on the Mac                     | Battery test                               | Founder                     |
| Quarterly                              | Legal pages, provider and store policies   | Legal/compliance            |
| Every 12 months per key                | Encryption key rotation                    | Platform lead               |
| On founder request, cadence undecided  | Neon point-in-time restore drill           | Platform lead               |
| Monthly, after the move                | `live.sh test-backup`, macOS updates       | Founder                     |
| Per release                            | Release train for the surface              | Runbook owner, founder asks |
| Once, on launch day                    | Restore launch cron schedules              | Platform lead               |

Upcoming due dates, read 2026-12-26:

- **2026-12-31, 19:13 UTC:** the free quota terms review in `apps/web/config/free-pools.json`
  (`termsReview.expiresAtMs`) ends. No free quota model serves today for another reason, a legal hold on
  its provider, so renewing the review alone turns nothing on (`docs/runbooks/free-quota-models.md`).
- **2027-01-05:** the first trust ledger rows reach 90 days: two rows last reviewed on 2026-10-07.
  The next follows on 2027-01-16. Most of the others were reviewed on 2026-12-19 or 2026-12-25
  (`docs/compliance/trust-claims.json`, `reviewedOn`). From the day after, `check:trust-claims` fails.
- **2027-08-17:** the next key rotation (`docs/security/security.md`, "Rotation cadence").

### On the Mac Studio

Once the product runs there. The commands are in `docs/runbooks/self-host.md`.

- **Weekly.** `live.sh check`. Repair what it says after "Look at this", such as a disk that fills up.
- **Monthly, about 45 minutes, in the early morning.** Install the macOS update and restart, type the
  password, `live.sh check`. Then `live.sh test-backup`. Put a version live with `live.sh update` even
  if nothing changed in the product: only that brings new versions of the programs in the containers,
  after merging what Dependabot proposes for them. In Cloudflare look at the tunnel's routes, its private
  network routes and the Worker routes of the domain: one you did not add means somebody else is in.
- **Yearly.** Pull the plug of the battery, not of the Mac, after `live.sh backup`: the Mac must shut down
  by itself before the battery is empty. Replace a battery that no longer lasts that long.

### Weekly: scheduled-run triage

Read the last scheduled run of every workflow in the table above. A failure becomes a row in
`audit/registers/known-flaws.md` or updates the existing one; a scheduled job left failing for two
weeks is not monitoring. The product's own detectors and where their alerts land are in
`docs/runbooks/incident-response.md`, "What detects an outage".

### Weekly: dependency and security updates

Dependabot opens up to five pull requests per ecosystem and waits seven days after a release, the
same age pnpm requires (`minimumReleaseAge` in `pnpm-workspace.yaml`); security updates skip the
wait. Patch and minor groups merge when CI is green; majors are read by hand against the
dependency's changelog. Merging never deploys: Git deployments are off in `vercel.json`. A security
advisory the scanners raise is fixed or accepted in the allowlist its gate reads, with an owner and
a reason (`scripts/scan-allowlist.json`, `scripts/semgrep-allowlist.json`), never silenced.

### Weekly: model catalog

Read the `Model Probe` artifact and each provider's deprecation page. A model change edits
`packages/ai/model-registry/catalog/models.curation.json` and runs `pnpm sync:models`; a generation
change moves a family slot with `pnpm models:families` and the promote or rollback scripts, under
the gates in `AGENTS.md` section 4. `pnpm sync:models:refresh` pulls provider metadata. A probe or
eval run that calls a paid provider beyond the scheduled jobs needs the founder's approval. What a
retirement means for callers: `docs/standards/deprecation-policy.md`, "Model lifecycle".

### Weekly: provider accounts and security

Two things happen without telling anybody, so somebody looks. First, an empty account at a model provider is a
log line and the word "unfunded" in `/admin#models`, Routing health; open it, then read the balance or limit of
each provider, gateway, sandbox and database account at the vendor (`docs/runbooks/provider-outage.md`, "An empty
account"). Second, open the security panel on `/admin#safety`: its alerts leave only by a pager, and none is set
up (`docs/runbooks/incident-response.md`, "Where the alert lands"). Balances go to the private archive, never here.

### Every 30 days and per expiry: free quota renewals

Two gates have to be renewed; a third, the hold on the provider, is a decision and not a renewal. A free quota
model serves only while a terms review recorded in `apps/web/config/free-pools.json`
and a console check recorded in the operator console within the last 30 days both hold; either one
lapsing turns every free quota model off at once (`docs/runbooks/free-quota-models.md`, "Console
check" and "Terms review", "Renewing it"). Renewing the terms review is a reviewed code change plus
a deploy, so it needs the founder's request. The reminder cron emails platform admins ahead of both
deadlines.

### Every 90 days: trust ledger

Each published row of the trust page has a review record in `docs/compliance/trust-claims.json`
(`reviewCadenceDays`: 90). Recheck each row against its proof and move its `reviewedOn` date before
the cadence runs out, following `docs/compliance/README.md`; `check:trust-claims` fails CI on a row
older than the cadence.

### Every 12 months: encryption keys

Rotate each key in the table under `docs/security/security.md`, "Rotation cadence", ahead of its
next-due date, using that section's procedure. Rotation re-encrypts production data with
`scripts/reencrypt.mjs`, so it runs only when the founder asks.

### Per incident and monthly: incident review

Severity 1 and 2 incidents get a postmortem within five working days and every follow-up becomes
a register row (`docs/runbooks/incident-response.md`, "Postmortem";
`docs/runbooks/incident-postmortem-template.md`). The monthly review reads open follow-ups and the
SLO objectives in `apps/web/lib/server/slo/catalogue.ts`, and closes or re-dates each.

### Monthly: cost review

Record last month's vendor invoices **before** 06:00 UTC on the 5th, as
`docs/runbooks/infrastructure-cost-allocation.md` says: the allocation cron runs then, and an invoice
recorded later is not used. By the 10th, do the monthly finance routine in
`docs/architecture/cost-accounting.md` and compare the month with the last. Figures go to the private archive only. Any change to a cron
schedule keeps `pnpm check:vercel-cost-loops` and the cron contract green
(`docs/runbooks/pre-launch-cost-posture.md`).

### Monthly: documentation

`check:doc-freshness` compares each registered document's `Last updated` with its last content
commit and fails beyond 120 days (`scripts/check-doc-freshness.mjs`). It proves the date is honest,
not that the text is true, so the monthly pass rereads the rows of
`docs/company/documentation-map.md` whose code moved that month and updates the owner. Deprecations whose removal date falls in the coming month are
listed in the same pass.

### Quarterly: legal pages, provider and store policies

Legal pages are compared with the current published policies of ChatGPT, Claude and Gemini, in our
own words and marked as not legal advice (D-2026-12-02-24); a changed page appends a version to
`docs/compliance/policy-versions.json`, which `check:policy-versions` holds to the printed date.
Provider terms and store rules are reread for every route and store the product uses;
`docs/compliance/global-distribution.md` carries its own last-review date. Store rules are also
reread before each store submission (`docs/runbooks/mobile-store-first-release.md`,
`docs/runbooks/chrome-web-store-publish.md`, `docs/runbooks/vscode-marketplace-publish.md`).

### On request: backup and restore

The logical drill runs weekly in CI. The Neon point-in-time drill (`scripts/db-restore-drill.mjs`)
touches the production project, so it runs only when the founder asks; no cadence is recorded, and
the drill log of `docs/runbooks/database-backup-restore.md` holds one run (2026-09-19). Record each
new run there. Recovery objectives and what the drills do
not prove: `docs/runbooks/business-continuity.md`. After the move the monthly drill is
`live.sh test-backup` (`docs/runbooks/self-host.md`, "Living with it").

### Per release: release trains

| Surface          | Trigger                              | Runbook                                                                                      |
| ---------------- | ------------------------------------ | -------------------------------------------------------------------------------------------- |
| Web              | Founder-requested manual deploy      | `docs/architecture/release-architecture.md`, section 12; `docs/runbooks/release-rollback.md` |
| CLI              | `v-cli-*` tag                        | `docs/runbooks/cli-release.md`                                                               |
| Desktop          | `v-cloud-desktop-*` tag              | `docs/runbooks/desktop-electron-macos-release.md`                                            |
| Mobile           | `v-mobile-*` tag, protected approval | `docs/runbooks/mobile-store-first-release.md`                                                |
| Chrome extension | `v-ext-*` tag, protected approval    | `docs/runbooks/chrome-web-store-publish.md`                                                  |
| VS Code          | `v-vscode-*` tag, protected approval | `docs/runbooks/vscode-marketplace-publish.md`                                                |

No fixed train is recorded; each surface ships when a change needs it and the founder asks. The
owner of each train is the `Owner:` line of its runbook.
Rollback for every surface: `docs/runbooks/release-rollback.md`. A release that changes a
caller-visible contract follows `docs/standards/deprecation-policy.md` first.

### Once, on launch day

Restore the launch-day cron schedules (`docs/runbooks/pre-launch-cost-posture.md`, "Launch-day
checklist"), then delete this section.
