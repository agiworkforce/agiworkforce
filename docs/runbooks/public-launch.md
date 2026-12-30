# Public launch plan

Status: Current
Owner: Platform lead; the founder for every outward step
Last updated: 2026-12-29

How the Free product becomes public on all six surfaces (Web, Desktop, Mobile, Chrome, CLI, VS Code):
what must be true first, in which order, who says go, and how people are told. The same process serves
every later launch.

This page orders the work. It does not own:

- what Free includes: `docs/product/commercial.md`, "Free On Each Surface";
- the steps of a release: the runbook of each surface, linked below;
- the state of a release or a migration: `docs/architecture/release-architecture.md` and
  `scripts/config/production-migrations-applied.json`;
- the move to our own machine: `docs/MAC_STUDIO_SETUP.md`;
- founder steps: `audit/decisions/founder-actions.md`.

State cells were read in the repository on 2026-12-26; the company gates and the last
column for the CLI and VS Code on 2026-12-29. Stores, consoles and production settings were
not read. Read the owner again before you trust a cell.

## Dates and what they mean

Four things name 2027-01-01. The founder settled the order on 2026-12-29 (D-2026-12-29-01): the move first,
the Free launch two calm weeks after it.

| Event                            | What is recorded                                                                                                                                                                                   | Source                                                                                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The production database is back  | Paused until about 2027-01-01. Until then nothing that needs an account can be relied on                                                                                                           | `docs/work/mac-studio-first-run.md`                                                                     |
| The move to the Mac Studio       | The full stack runs there by 2027-01-01 (D-2026-12-25-02). Prepared, not done. The operator checklist asks for 30 days' notice to business customers, and gives 2027-01-25 if posted on 2026-12-26 | `docs/decisions/2026-12-25-zero-infrastructure-cost.md`; `docs/compliance/server-operator-checklist.md` |
| The public Free launch           | Internal target, not announced. The site says "Release date to be announced"                                                                                                                       | `LAUNCH` in `apps/web/lib/marketing-constants.ts`                                                       |
| The first day a plan may be sold | A floor, not a date to open (R-07)                                                                                                                                                                 | `docs/decisions/2026-11-28-recorded-founder-instructions.md`                                            |

They depend on each other in four ways:

- The database has to answer before migrations 0487 and later can run, and they must run before the code on
  `main` serves (`docs/runbooks/release-rollback.md`).
- The policy pages on `main` that say where data lives (such as `/subprocessors`, `/dpa`, `/security`,
  `/sla`, `/data-use` and the help article `apps/web/content/support/enterprise-security.md`, "Data residency"; most dated 2026-12-25 in `POLICY_LAST_UPDATED`, `apps/web/lib/legal-constants.ts`) describe the
  service on our own server. On the current hosting they would be untrue, and a production build on Vercel stops while they
  say so (`apps/web/scripts/check-hosting-disclosure.mjs`). So the code on `main` and the
  move belong together, unless the policy text is held back.
- The move is one machine without a second. Its own plan asks for two calm weeks before the old hosting
  ends.
- A private repository stops the public CLI download until files are served from our own store
  (`docs/runbooks/private-repository.md`, Part 1).

**The order:** database back, move with the current `main` and run the
waiting migrations on the machine's copy (`docs/MAC_STUDIO_SETUP.md`, steps 8 and 11), two calm weeks, Free launch, and sales as a separate decision later. The launch therefore has no date of its own: it is the day of the switch
plus two calm weeks. If a business uses AGI, the switch waits until 30 days after the notice
(`docs/compliance/server-operator-checklist.md`). A notice posted on 2026-12-29 allows the switch on 2027-01-28 and the
launch on 2027-02-11; without a business among the accounts both can come as soon as the database answers.

## What is true today

- Free is open to every signed-in account with no invitation (D-2026-12-01-01).
- Production web serves the merge of pull request 732 (2026-12-21) with migrations through 0486. Pull
  request 735 and every later one are on `main` and not deployed.
- The deployment workflows `deploy-production.yml`, `deploy-staging.yml` and
  `deploy-signaling-server.yml` are disabled by hand on GitHub. A merge deploys nothing.
- The only published GitHub release is `v-cli-0.0.1`.
- No plan is on sale. A Free account meets the upgrade waitlist.
- No Free journey is recorded as seen working in production on any surface
  (`knowledge-base/70-qa/start-here/free-launch-readiness.md`, Levels).

## Go or no-go: every surface

A surface joins the launch when all six are true. One "no" keeps it at "Coming soon".

1. A person can get the released build from its public place.
2. On that build, a Free account does everything `docs/product/commercial.md` scopes for the surface, and
   each line of `docs/product/requirements.md` section 23.4 that applies has an evidence record. A record
   from a local build proves the code, not the release.
3. No file in `audit/blockers/` names the surface.
4. The way back is known (section "Stop and go back").
5. Its label in `apps/web/lib/surface-status.ts`, its help article and its store text say the same thing.
6. `node scripts/check-audit-progress.mjs` shows no release-blocking row for the surface, or each one has
   a reviewed line in `audit/registers/release-classification.csv`. The check reads all surfaces together.
   On 2026-12-29 it fails, with 273 release-blocking rows and 10 blocker files; the count by app is in
   `docs/standards/qa-governance.md`, section 16. Whether rows of the shared sections and of other apps
   count is not decided; the founder answers.

Closing line 2 needs the founder's word: Free checks were limited to local builds on 2026-12-04
(`docs/work/engineering-org/README.md`, decision log).

| Surface | Public today                                                                                                                                                       | Free evidence                                                                                                     | Still needed for "go"                                                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | Yes, at the pull request 732 build                                                                                                                                 | Local builds only: a streamed answer, history, projects, a PDF, limits. Sign-up with an email code was never seen | A deploy of `main`, then sign-up, a first answer on the default model choice, and the other Free lines on that build                                                                                                 |
| Desktop | No release. Label: Coming soon                                                                                                                                     | An unpackaged local app only                                                                                      | Every step of `audit/blockers/38-desktop-public-release.md`                                                                                                                                                          |
| Mobile  | No store release recorded. Label: Coming soon. Google rejected Android version code 13 on 2026-11-26; Apple has 0.0.1 build 7 waiting for review (read 2026-12-29) | Simulator and emulator, local server                                                                              | `docs/runbooks/mobile-store-first-release.md` in its order; section 2 lists what stops a submission                                                                                                                  |
| Chrome  | Store version 0.0.5, uploaded by hand (store read 2026-12-04). Source is 0.0.6                                                                                     | A local build. Sign-in on the store build was never seen                                                          | `audit/blockers/35-chrome-web-store-release-blockers.md`, then a tagged version                                                                                                                                      |
| CLI     | `v-cli-0.0.1`, older than the safety fixes on `main`. Source is 0.0.11                                                                                             | A local build: sign-in and an own-key answer. No answer from a local model was completed                          | The candidate 0.0.11 is built and installs on macOS. The founder pushes the tag (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`), then `install.sh` on Linux, and record                             |
| VS Code | Marketplace 0.0.1 preview, uploaded by hand (last recorded read 2026-12-04). Source is 0.0.2                                                                       | A local package with a local CLI                                                                                  | The CLI release first, then the oldest accepted CLI version raised (blocker 14), then a tagged version (`docs/runbooks/vscode-marketplace-publish.md`). A package of 0.0.2 was built and scanned clean on 2026-12-29 |

Web, CLI, VS Code and Chrome read "Available now" on the site. For the CLI and VS Code that label is ahead
of the release (D-2026-12-01-11 against blocker 14); see "Open decisions".

## Go or no-go: the company

| Gate                                     | State on 2026-12-29                                                                                                                                                                                                                               | Owner                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The order of the events is decided       | Yes: the move, two calm weeks, the Free launch (D-2026-12-29-01)                                                                                                                                                                                  | Founder, this page                                                                            |
| Proof of ownership in account recovery   | Open: nobody may use the recovery controls until it is decided, while the site offers recovery                                                                                                                                                    | Founder, `audit/decisions/open-questions.md`, 50                                              |
| Somebody outside our machines watches us | Not set up: the code exists, the accounts and variables are founder steps                                                                                                                                                                         | `docs/runbooks/incident-response.md`, External monitoring; F12 in founder-actions; blocker 32 |
| Exposed credentials rotated              | Open, blocks the public launch (`SEC-W2-EXPOSED-CREDENTIALS-UNROTATED-01`)                                                                                                                                                                        | founder-actions, "[Security] Rotate the credentials"                                          |
| Deleted items are really purged          | Off until the founder switches it on (`WEB-RECENTLY-DELETED-PURGE-DISABLED-01`). The purge passed on a real database on 2026-12-29. The policy promises 30 days, so switch it on first                                                            | founder-actions, "[Privacy]"                                                                  |
| Public and legal text reviewed           | Brought in line with the code on 2026-12-29. Open for the founder: the review itself, and whether the EU needs a representative                                                                                                                   | founder-actions, "[Legal] Review the public and legal text"; `docs/compliance/README.md`      |
| Migrations before code                   | 0486 applied; 0487 to 0522 waiting. 0487 to 0521 practised in order on a copy, by an owner without superuser rights                                                                                                                               | `docs/runbooks/release-rollback.md`                                                           |
| Release environments and signing         | Partly done                                                                                                                                                                                                                                       | founder-actions, "[Release] GitHub environments and variables"                                |
| Model providers answer and are funded    | The production key of one provider was rejected on 2026-12-04 and one gateway needs credit; not read again                                                                                                                                        | founder-actions, "[Models]" and "[Providers]"                                                 |
| Free model pools stay on                 | No effect on the launch: their provider is held, so none serves. Their terms review ends on 2026-12-31 and is renewed when the hold is lifted                                                                                                     | founder-actions, "[Free quota]"; `docs/runbooks/free-quota-models.md`                         |
| Rollback practised                       | Every waiting step was taken back on a copy on 2026-12-29. The drill against Vercel cannot run (`CI-ROLLBACK-DRILL-CONFIG-MISSING-01`) and no floor is set (`RELEASE-ROLLBACK-FLOOR-UNSET-01`); our own machine needs neither. More in blocker 33 | `docs/runbooks/release-rollback.md`                                                           |
| Free cannot be stopped by a few accounts | Closed in code: every account keeps room, and one network has a share of the day (migrations 0515 to 0517). It takes effect with the release                                                                                                      | `audit/registers/launch-risks.md`, LR-01                                                      |
| Mail reaches a reader                    | `contact@agiworkforce.com` has no confirmed reader                                                                                                                                                                                                | F12 in founder-actions                                                                        |
| Help covers what Free includes           | Done in text: `apps/web/content/support/billing-and-plans.md`, "What Free includes"; `check:help-feature-map` guards it                                                                                                                           | `docs/runbooks/support-operations.md`                                                         |
| Continuity and breach gaps accepted      | Open: the move and the way back were rehearsed with made-up data, not on the real machine; no staffed on-call; mail to everyone affected built and never drilled (blockers 31, 34, 37). No record says whether they block Free                    | Founder; `docs/runbooks/business-continuity.md`                                               |

## The launch process

Use it for the Free launch and for any later feature or surface.

| Step           | What happens                                                                  | Who                                                             | Done when                                                      |
| -------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------- |
| 1. Brief       | Fill in the launch brief below                                                | product-manager with the engineer who owns the surface          | Every field has an answer or says "unknown" with who finds out |
| 2. Readiness   | Collect the evidence and give a verdict per surface                           | release-readiness-auditor; qa-lead supplies missing evidence    | Every gate is yes, or the founder accepted the "no" in writing |
| 3. Text        | Release note, help article, store text, site copy, prepared support answers   | The writers in "Release communications"                         | Each text describes the build that will be released            |
| 4. Go or no-go | The founder reads the brief and the verdict and says yes or no. Silence is no | Founder                                                         | The answer and its date are in the brief                       |
| 5. Release     | Migrations, then code, then clients. Start stores first: review takes longest | release-manager; the founder runs or approves each outward step | The released build is the one that was accepted                |
| 6. Prove       | Repeat the Free journey on the released build and record it                   | qa-lead                                                         | New rows in `audit/ledger/verification-records.jsonl`          |
| 7. Label       | Change the surface's label, then announce                                     | web-frontend-engineer; founder for the announcement             | Site, help and store agree                                     |
| 8. Watch       | Read alerts, cases and feedback daily for the first week                      | customer-support-specialist and site-reliability-engineer       | The first weekly review is written                             |

Google describes the same idea as a launch checklist that also asks what happens when a dependency fails
and who watches the monitoring ([Google SRE book, Launch checklist](https://sre.google/sre-book/launch-checklist/),
read 2026-12-26).

### Order for the Free launch

1. Rotate the credentials, set up the outside monitor and run its drill, confirm
   the purge, finish the legal text.
2. Start the mobile store steps. The app needs the web deployment its runbook names.
3. Bring the database back, apply 0487 and later, then put `main` in service at the chosen home.
4. Release the CLI. VS Code and Desktop follow it, because both use it.
5. Release Chrome. It does not wait for the CLI.
6. Restore the launch-day schedules (`docs/runbooks/pre-launch-cost-posture.md`) and wipe the test billing
   rows (founder-actions, "[Release] Wipe test billing at launch").
7. Change labels, then the public date label, then announce.

### On the day

- `/api/version` names the intended commit, and no migration is pending.
- A test alert reached the founder from outside our machines.
- A Free account sees the waitlist and no payment form.
- If the product still runs on Vercel, `node scripts/release/rollback.mjs --dry-run --reason "launch-day check"`
  names a target and a rollback floor (`docs/runbooks/release-rollback.md`, "The rollback floor"). On the Mac,
  `docs/runbooks/self-host.md` holds the way back.
- The person on duty knows the kill switches in `apps/web/lib/feature-flags/kill-switches.ts`.
- Each label matches what a person can install in that minute.
- The support inbox and the desk have a named reader for the day.

## Launch brief template

Copy it into the work item, not into a new document.

```text
Launch: <feature or surface>
Owner and date asked for:
Who it is for, and what they can do after it that they could not before:
Surfaces and plans that get it, and those that do not:
Status per surface: <implemented on main / switched off / awaiting migration / released>
Evidence on the released build: <record id, surface, date>
Known limits we tell people:
Known flaws we accept, by ID:
Needs first: <migration, setting, vendor account, legal text>
Switch and way back: <flag, kill switch, previous version>, and who may use it:
What we watch in week one, and the number or event that makes us stop:
Texts: release note / help article / store text / site copy / support answer, with links:
Founder decision: <go or no-go, date, conditions>
```

## Release communications

Write for the person the change reaches, in the place they already look. Never announce something before the
build that carries it is out. Drafts come from the roles below. The founder approves and publishes
everything that leaves the repository.

| Change                           | Where people read it                                                                                                                                | Written by                                                   | Before it goes out                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Anything a user can notice       | `CHANGELOG.md`, in the pull request that makes the change                                                                                           | The engineer who made it; release-manager edits              | Plain words, grouped by surface                                                                                 |
| A release                        | `/release-notes`, from `RELEASES` in `apps/web/lib/changelog-entries.ts`                                                                            | release-manager                                              | The newest entry there is 2026-11-30, so the December work still needs its entries. Only released changes go in |
| A headline release, on phones    | A push to accounts that turned product updates on: `/api/admin/product-updates`. One announcement per release note                                  | release-manager; the founder sends it                        | It has a route and no console button. iOS delivery waits on `MOBILE-PUSH-APNS-CREDENTIALS-01`                   |
| A feature that works differently | The help article in `apps/web/content/support/`                                                                                                     | documentation-specialist                                     | In the same release. `check:support-claims` ties its sentences to tests                                         |
| A store version                  | "What's new" and listing text in `apps/mobile/store-listing/`; `apps/extension/docs/chrome-web-store-listing.md`; `apps/extension-vscode/README.md` | The engineer of the surface with documentation-specialist    | Matches the submitted build and sells nothing                                                                   |
| An outage                        | `/status`                                                                                                                                           | The person leading the incident                              | `docs/runbooks/incident-communication.md`                                                                       |
| A breaking change or a removal   | Release note, a notice in the product, and the notice period                                                                                        | Engineer with release-manager                                | `docs/standards/deprecation-policy.md`                                                                          |
| A price change                   | Email and in the product, effective only at renewal (D-2026-12-02-21)                                                                               | billing-subscription-engineer with legal-compliance-reviewer | The subscriber email has to be built first                                                                      |
| A policy change                  | The policy page and its version record                                                                                                              | legal-compliance-reviewer                                    | `docs/compliance/README.md`; it also says never to promise emailed notice                                       |
| A launch story                   | Blog, video, social posts                                                                                                                           | The Marketing roles                                          | The claims gate in `docs/marketing/README.md`; blog posts are approved one at a time (D-2026-12-02-20)          |

**To add a release note:** after the build is live, add an object at the top of `RELEASES` with `date`, `headline` and
`body`: one sentence for each change, each starting with the surface ("Web:"). Set `billing: true` for a billing change.
Take the lines from `CHANGELOG.md`, and leave out what is not deployed or is switched off. The founder approves it with
the merge and the deploy.

There is no tool that mails a list of customers, so no plan may depend on one.

## Stop and go back

| Surface            | Lever                                                                                                                                                                                                                                | Steps                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Web on Vercel      | Return to the previous deployment. It never reverts the database, so check that the older code can read the newer schema                                                                                                             | `docs/runbooks/release-rollback.md`                                                        |
| Web on the Mac     | Return to the previous version, or back to Vercel and Neon while both projects exist                                                                                                                                                 | `docs/runbooks/self-host.md`, "Going back to Vercel"                                       |
| All Cloud features | Kill switches in `apps/web/lib/feature-flags/kill-switches.ts`; setting `AGI_MANAGED_COMPUTE_PRIVATE_BETA` to `off` (`apps/web/lib/managed-compute-gate.ts`) stops managed model use, and needs a redeploy or restart to take effect | `docs/runbooks/release-rollback.md`                                                        |
| Mobile             | Server levers, then a new binary through review. The app asks for over-the-air updates, but nothing here publishes one (`docs/runbooks/mobile-store-first-release.md`, D8)                                                           | `docs/runbooks/release-rollback.md`, "Mobile: what can be stopped"                         |
| CLI                | Mark the release a prerelease or delete it, publish a fixed one                                                                                                                                                                      | `docs/runbooks/cli-release.md`, "Pulling a bad release"                                    |
| Chrome and VS Code | Store recovery                                                                                                                                                                                                                       | `docs/runbooks/chrome-web-store-publish.md`; `docs/runbooks/vscode-marketplace-publish.md` |
| Desktop            | A published file is never replaced. Publish a higher version                                                                                                                                                                         | `docs/runbooks/desktop-electron-macos-release.md`                                          |

After a launch, detection, severity and notice follow `docs/runbooks/incident-response.md`, and cases follow
`docs/runbooks/support-operations.md`.

## Starting to sell is its own launch

It needs a separate go. The gates are in `docs/product/commercial.md`, "Paid Acquisition Gate", and the
founder steps in founder-actions under "[Billing / Stripe] Live-mode cutover", "[Billing] Tax registrations before the first
web sale" and "[Billing] The removed Basic
plan". Credits without a plan are implemented on main, switched off and awaiting migration 0488. Phones sell
nothing in version 1.

## Open decisions

1. The order of the four events, and whether business customers need the 30 days' notice.
2. Whether Free checks may run on released builds and in production. The surface gate needs it.
3. Whether the CLI and VS Code keep the label "Available now" before a fixed CLI is out.
4. The day the public date label changes.
5. Whether release-blocking rows of the shared sections and of other apps hold a surface back (gate 6).
