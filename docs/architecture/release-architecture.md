# Release architecture

Status: Current
Owner: Platform lead
Last updated: 2027-01-01

What is deployable, in what order, from what artifact, with what credential, and
what happens when a release is wrong. The policy behind the web gate is
`docs/development/ci-and-deploys.md` and the rollback procedure is
`docs/runbooks/release-rollback.md`; this file is the shape of the whole thing,
so nobody has to reconstruct it from the workflow files. It also owns the list of
what is on `main` and not on for people ("Merged, migrated, deployed, switched on").
Which home serves production, and which environments exist, is
[`infrastructure.md`](infrastructure.md).

Every fact here is read from `.github/workflows/` and the registries those
workflows use. Where a surface has no path for something, the row says so.

## Current state

Read on 2026-12-26 through the GitHub API, `/api/version` and the repository. This describes the hosted home. The
move to our own machine is decided and prepared, not done; a release there is `live.sh migrate <commit>`, then
`live.sh update <commit>` (`docs/runbooks/self-host.md`).

| Question                              | Answer                                                                                                                                                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What does production serve?           | The merge of pull request 732 (2026-12-21). Pull request 735 and every later one are on `main` only                                                                                                                                         |
| Its database                          | Migrated through 0486, recorded 2026-12-21 in `scripts/config/production-migrations-applied.json`, which owns that number. 0487 and later are not applied. The database is recorded as paused until about 2027-01-01, so they cannot be now |
| Workflows disabled by hand            | `deploy-production.yml`, `deploy-staging.yml`, `deploy-signaling-server.yml`, `release-desktop.yml` (the retained Tauri build) and `build-windows-release.yml`                                                                              |
| Workflows that are active             | Every other one this file names, `release-cli.yml` and `rollback-drill.yml` among them. Active does not mean it ever produced a release                                                                                                     |
| Does a merge deploy?                  | No. `vercel.json` sets `git.deploymentEnabled` to false, and the deploy workflows are off. Web is deployed by hand (section 12)                                                                                                             |
| Can `main` be deployed to Vercel now? | Not as production. The build stops while the legal pages say that the app runs on our own server (section 12, "When the build stops at the legal pages")                                                                                    |
| What is published?                    | One GitHub release, `v-cli-0.0.1` (2026-11-21). Chrome 0.0.5 and VS Code 0.0.1 preview, uploaded by hand, were in their stores when last read on 2026-12-04 (`docs/runbooks/public-launch.md`)                                              |
| How does `main` move?                 | Through the merge queue. The `main-protection` ruleset asks for a pull request with its threads resolved and the check `CI complete` (section 11)                                                                                           |

Sections 1 to 4, 8 and 9 describe the contract the web workflows enforce when
enabled, not the path production takes today; the `production-drift` alarm is a
job in `deploy-production.yml` and does not run while that workflow is disabled.
`docs/development/ci-and-deploys.md` carries the same statement.

## Merged, migrated, deployed, switched on

A change reaches a person only after four separate gates. "It is merged" says nothing about the other three, so say
which one you mean.

```mermaid
flowchart LR
  merged["1. Merged: the code is on main"] --> migrated["2. Migrated: the production database has its tables"]
  migrated --> deployed["3. Deployed: production serves the code, or a client version is released"]
  deployed --> on["4. Switched on: a flag, a setting or a release constant lets people reach it"]
```

| Gate        | How to check it                                                                                             | Who opens it                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Merged      | `git log main`                                                                                              | A pull request through the queue                                      |
| Migrated    | `appliedThrough` against the newest file in `apps/web/db/neon`                                              | The founder, before the code that needs it is promoted                |
| Deployed    | `/api/version` for the web, the downloads address or the store for a client                                 | The founder (R-01)                                                    |
| Switched on | The owner file in the table below; flags and levers at `/admin#features`, model switches at `/admin#models` | See the table. A constant in code needs all three earlier gates again |

A capability that passed all four is still not "seen working" until a run is recorded in
`audit/ledger/verification-records.jsonl`.

### On main and not on for people

Read in the code on 2026-12-26. "Default" is what a deployment without the setting or flag does; what production has
set was not read. Everything merged after pull request 732 also waits for a deployment, and that deployment for
migrations 0487 and later.

| Capability                                                                                                     | Status                                                                                                         | The switch, and its owner file                                                                                                                                                                                                      | Default                                                                                                         | What opens it                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Credits without a plan                                                                                         | Implemented on main, switched off, awaiting migration 0488, not deployed                                       | `platform.pay_per_use`, `apps/web/lib/feature-flags/platform-levers.ts`                                                                                                                                                             | Off                                                                                                             | 0488 before the code, then the six conditions in `docs/runbooks/release-rollback.md`                                                                |
| An invite code that names no plan gives Free                                                                   | Implemented on main, awaiting migration 0487, not deployed                                                     | None                                                                                                                                                                                                                                | ---                                                                                                             | The next production migration                                                                                                                       |
| Product improvement engine: reports are sorted into problems, then agents look for the cause and write the fix | Implemented on main, switched off, awaiting migrations 0489 and 0490, not deployed                             | `platform.product_improvement`, `apps/web/lib/feature-flags/platform-levers.ts`. How far it goes is the setting `improvement_autonomy`; its runner's schedule on GitHub also waits for the repository variable `IMPROVEMENT_RUNNER` | Off                                                                                                             | 0489 and 0490 before the code, then the conditions and steps in `docs/runbooks/product-improvement.md`                                              |
| Paid upgrades for everybody                                                                                    | Implemented on main, switched off                                                                              | `billing.upgrades_open`, `apps/web/lib/feature-flags/billing-upgrades.ts`                                                                                                                                                           | Closed, except with a code                                                                                      | The founder, not before 2027-01-01 (R-07), with a live price catalog                                                                                |
| Checkout, top-ups and automatic reload                                                                         | Implemented on main, switched off by default                                                                   | `platform.checkout`, `apps/web/lib/feature-flags/platform-levers.ts`, with `STRIPE_CHECKOUT_ENABLED` under it. `false` in the setting wins over the console                                                                         | Closed, also when the stored value cannot be read. The build in production still reads an unset setting as open | The founder, not before 2027-01-01 (R-07)                                                                                                           |
| Usage promotions                                                                                               | Implemented on main, switched off                                                                              | `billing.usage_promotions`, `apps/web/lib/feature-flags/usage-promotions.ts`                                                                                                                                                        | Off                                                                                                             | The founder creates one                                                                                                                             |
| Ads pilot                                                                                                      | Implemented on main, switched off                                                                              | `ads.serving`, `ads.surface`, `ads.region`, `ads.provider.house`, `apps/web/lib/ads/flags.ts`                                                                                                                                       | Off                                                                                                             | The founder (`docs/decisions/2026-12-08-ads-pilot-built-switched-off.md`)                                                                           |
| An agent on its own cloud computer                                                                             | Implemented on main, switched off                                                                              | `computer.agent_home`, `apps/web/lib/feature-flags/cloud-computer.ts`. Only an override that names one account counts                                                                                                               | Off                                                                                                             | The founder's open answers (`docs/specs/cloud-computer-agent/README.md`)                                                                            |
| Model calls from inside an artifact                                                                            | Implemented on main, switched off                                                                              | `AGI_ARTIFACT_AI_ENABLED`, `apps/web/lib/server/artifact-ai-switch.ts`                                                                                                                                                              | Off                                                                                                             | The founder, and the consent text                                                                                                                   |
| Chat files above the size a message carries                                                                    | Implemented on main, switched off                                                                              | `CHAT_LARGE_FILES_ENABLED`, `apps/web/lib/server/chat-file-intake/readiness.ts`                                                                                                                                                     | Off                                                                                                             | A deployed malware scanner; the same file checks the rest                                                                                           |
| Cloud coding turns that survive a restart                                                                      | Implemented on main, switched off by default                                                                   | `AGI_DURABLE_CODE_TURNS`, `apps/web/lib/workflows/start-cloud-code-turn-workflow.ts`                                                                                                                                                | Off                                                                                                             | One turn watched working                                                                                                                            |
| Decisions made by a small model                                                                                | Implemented on main, switched off                                                                              | `decision.*`, `apps/web/lib/feature-flags/decision-flags.ts`                                                                                                                                                                        | Off                                                                                                             | A passed evaluation, then shadow (`docs/specs/semantic-decisions/system-design.md`)                                                                 |
| Remote Control and pairing                                                                                     | Implemented on main, switched off; shown as "Coming soon", and the server refuses                              | `REMOTE_CONTROL_RELEASE_STATE`, `packages/contracts/types/src/remote-control-release.ts`                                                                                                                                            | Coming soon                                                                                                     | A deployed relay, and the founder (R-02)                                                                                                            |
| Company sign-in (SSO)                                                                                          | Implemented on main, switched off; "Coming soon", and the server refuses                                       | `ENTERPRISE_SSO_RELEASE_STATE`, `packages/contracts/types/src/sso-release.ts`                                                                                                                                                       | Coming soon                                                                                                     | The identity vendor's paid plan, and the founder                                                                                                    |
| Connectors                                                                                                     | Partially implemented: a named list is released, the rest is "Coming soon"                                     | `SELECTIVELY_RELEASED_CONNECTOR_IDS`, `packages/contracts/types/src/connector-release.ts`                                                                                                                                           | Coming soon                                                                                                     | For one more: one full run recorded. For any in production: `CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY` there (`docs/runbooks/connector-oauth-apps.md`) |
| Connector tools for named agents and scheduled runs                                                            | Implemented on main, switched off; they are offered none                                                       | `CONNECTOR_RELEASE_STATE`, `packages/contracts/types/src/connector-release.ts`; the gate is `connectorsAllowedWithoutRequest` in `apps/web/lib/connectors/connector-capability.ts`                                                  | Coming soon                                                                                                     | The general connector release                                                                                                                       |
| Gmail and Google Calendar triggers                                                                             | Implemented on main, switched off                                                                              | `triggerSourceAvailable`, `apps/web/lib/triggers/trigger-types.ts`, which reads `CONNECTOR_RELEASE_STATE`                                                                                                                           | Off                                                                                                             | The general connector release                                                                                                                       |
| A second model family for Auto on Free, when the first cannot answer                                           | Implemented on main, not deployed                                                                              | None; `tierFallbackSlots` in `packages/ai/model-registry/catalog/routing-policies.json`                                                                                                                                             | ---                                                                                                             | The next web deployment                                                                                                                             |
| The Free lane, which serves a Free turn on a route without a charge                                            | Implemented on main, switched off                                                                              | `AGI_FREE_LANE_MODE`, `apps/web/lib/services/free-lane/mode.ts`                                                                                                                                                                     | Off                                                                                                             | The setting at `prefer` or `strict`; no record says when ([`provider-routing.md`](provider-routing.md))                                             |
| Response budget set by a small model in Auto                                                                   | Implemented on main, switched off                                                                              | `routing.response_assessment` (observe only) and `routing.response_assessment_apply`, `apps/web/lib/feature-flags/routing-flags.ts`                                                                                                 | Off                                                                                                             | A measured shadow report, then an approved group (`docs/specs/jev-auto-routing/spec.md`)                                                            |
| Sending product events to PostHog                                                                              | Implemented on main, switched off                                                                              | `FIRST_COOKIE_NOTICE_WITH_POSTHOG`, `apps/web/lib/legal-constants.ts`, and two settings read in `apps/web/shared/lib/posthog-analytics.ts`                                                                                          | Off (`null`)                                                                                                    | A published cookie notice that names PostHog, then its key and US host, which the founder creates (`audit/decisions/founder-actions.md`)            |
| Final deletion of items in Recently deleted                                                                    | Implemented on main, switched off                                                                              | `platform.soft_deleted_purge`, `apps/web/lib/feature-flags/platform-levers.ts`                                                                                                                                                      | Off: the job only reports                                                                                       | The founder. It is a published promise (`WEB-RECENTLY-DELETED-PURGE-DISABLED-01`)                                                                   |
| AGI Code view in Desktop                                                                                       | Implemented on main, switched off and not packaged                                                             | The `agiCode` preference, `apps/desktop/electron/garnishCore.ts`                                                                                                                                                                    | Off                                                                                                             | Packaging and signing ([`agi-code.md`](agi-code.md))                                                                                                |
| Connected apps in artifacts                                                                                    | Implemented on main, switched off; the server answers 403                                                      | `CONNECTOR_RELEASE_STATE`, `packages/contracts/types/src/connector-release.ts`; the gate is `apps/web/lib/services/artifact-connector-gate.ts`                                                                                      | Coming soon                                                                                                     | The general connector release                                                                                                                       |
| Fast mode                                                                                                      | Implemented on main, offered by no model                                                                       | `fastTier` in `packages/ai/model-registry/catalog/models.curation.json`                                                                                                                                                             | Not shown                                                                                                       | A model that has it, and question 27 in `audit/decisions/open-questions.md`                                                                         |
| Health records and bank accounts                                                                               | Partially implemented, not available                                                                           | No switch; `docs/decisions/2026-09-27-founder-decisions.md`, D-2026-09-28-08                                                                                                                                                        | Not available                                                                                                   | The founder's vendor agreement, and legal review                                                                                                    |
| The model catalog of 2026-12-22 to 24, and routing that prefers the model's own maker                          | Implemented on main, not deployed (PR 736). Production serves an older catalog with other models in some slots | None                                                                                                                                                                                                                                | ---                                                                                                             | The next web deployment                                                                                                                             |
| Purchases inside the phone apps                                                                                | Implemented on main, switched off                                                                              | `nativePurchases` in `apps/mobile/src/features/billing/storePurchases.json`, and `MOBILE_IAP_ENABLED`                                                                                                                               | Off                                                                                                             | Store agreements, a new build                                                                                                                       |
| Phone features left out of the first version                                                                   | Implemented on main in part, compiled off                                                                      | `FEATURES`, `apps/mobile/lib/v1FeatureFlags.ts`                                                                                                                                                                                     | Off for each `false`                                                                                            | A product decision, a new build                                                                                                                     |
| Video chosen by Auto                                                                                           | Switched off: the slot is empty. A person can still pick a video model                                         | `video_generation` in `packages/ai/model-registry/catalog/routing-policies.json`                                                                                                                                                    | Unavailable                                                                                                     | One paid probe and an evaluation (`docs/runbooks/model-lifecycle.md`)                                                                               |
| The newer chat system prompt                                                                                   | Implemented on main, not in use                                                                                | `CHAT_SYSTEM_PROMPT_PINNED_VERSION`, `apps/web/lib/prompts/chat-system-prompt.ts`                                                                                                                                                   | The pinned, older one                                                                                           | Its evaluation gate                                                                                                                                 |
| Premium models for Free during an event                                                                        | Implemented on main, switched off                                                                              | `AGI_EVENT_ENABLED`, `apps/web/lib/server/event-access.ts`                                                                                                                                                                          | Off                                                                                                             | The founder                                                                                                                                         |
| Our own runners and download store                                                                             | Implemented on main, switched off                                                                              | The repository variable `AGI_RUNNERS`; `apps/web/lib/releases/downloads.json`                                                                                                                                                       | GitHub's machines and releases                                                                                  | `docs/runbooks/private-repository.md`                                                                                                               |
| Production on our own machine                                                                                  | Implemented on main, not deployed                                                                              | `infrastructure/self-host`                                                                                                                                                                                                          | Vercel and Neon                                                                                                 | `docs/MAC_STUDIO_SETUP.md`                                                                                                                          |
| Desktop and the phone apps                                                                                     | Implemented on main, never released                                                                            | `SURFACE_STATUS`, `apps/web/lib/surface-status.ts` (a label; the release itself is a tag)                                                                                                                                           | Coming soon                                                                                                     | Section 1, and the blockers it names                                                                                                                |
| Rewinding a Cloud coding chat also removes the messages from the account                                       | Implemented on main, not released                                                                              | `MINIMUM_SUPPORTED_RUNTIME_VERSION`, `packages/contracts/types/src/developer-session-versioning.ts`                                                                                                                                 | The published CLI 0.0.1, which cuts only the local copy                                                         | A CLI release, then that version raised before VS Code or Desktop ships (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`)            |
| A coding chat says when it is apart from its account or its project                                            | Implemented on main, not released                                                                              | None. VS Code asks the CLI whether it offers `cloudProjectInstructions`, `projectAddedBy` in `apps/extension-vscode/src/features/surfaces/turnAccountContext.ts`                                                                    | The published CLI 0.0.1, which says nothing                                                                     | A CLI release, then a VS Code release (`VSCODE-OLDER-CLI-PROJECT-FILES-UNSAID-01`)                                                                  |

When you switch one on, delete its row in the same change and add the user-facing line to `CHANGELOG.md`. When you
merge something that is not on, add its row.

### The next releases, in order

The order follows from the gates. Dates, and whether the Free launch comes before or after the move, are the
founder's: `docs/runbooks/public-launch.md`, "Dates and what they mean".

1. **The database answers again.** Nothing below it can start.
2. **Migrations 0487 and later,** in one run, after the candidate was built (R-03) and at a quiet time: 0490 builds an
   index on the table that model calls write their cost to, and 0495 one on the table with a row for every turn, and
   writes to those tables wait meanwhile. If the move comes first, they run on the Mac's copy with
   `live.sh migrate`, not on Neon.
3. **The web application** from a green commit on `main`, at the home that is chosen. The policy pages on `main`
   describe our own machine as the home, so they go live together with the move or must be changed first.
   Until they are changed, a production build on Vercel stops; our own machine builds them (section 12).
4. **The CLI.** `apps/cli/Cargo.toml` names the next version. VS Code and Desktop both use it, so they follow it.
5. **VS Code and Desktop,** each by its own tag and runbook. **Chrome** and **Mobile** wait for no other client, only
   for the web deployment and their stores.
6. **Switches,** one at a time, each with its own conditions from the table above.

## 1. Deployable components

| Component          | Released by                                                                                              | Trigger                                                           | Artifact                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Web application    | `.github/workflows/deploy-production.yml` (disabled; deployed manually)                                  | Green CI on `main` when enabled                                   | A Vercel deployment of one commit                                                                                                |
| Artifact sandbox   | The same workflow, as a separate surface                                                                 | Green CI on `main`                                                | A second Vercel deployment                                                                                                       |
| Staging web        | `.github/workflows/deploy-staging.yml` (disabled)                                                        | Green CI on `main`                                                | A preview-environment build of the same commit, not the production artifact                                                      |
| CLI                | `.github/workflows/release-cli.yml` builds, `scripts/release/publish-cli-local.sh` signs and publishes   | Tag `v-cli-*`                                                     | Signed release archives                                                                                                          |
| Public Desktop     | `scripts/release/publish-desktop-mac-local.sh` on the owner's Mac                                        | Run by hand at a `v-cloud-desktop-*` tag                          | Signed/notarized Electron macOS installers and update archives on the downloads address                                          |
| Retained Tauri     | `.github/workflows/release-desktop.yml` (disabled)                                                       | Tag `v-desktop-*`                                                 | Signed Tauri bundles; retained internal scope                                                                                    |
| Mobile             | `.github/workflows/release-mobile.yml`                                                                   | Tag `v-mobile-*`                                                  | Store builds through Expo; the Android bundle is first opened on two Android versions (`android-launch.yml`)                     |
| VS Code extension  | `.github/workflows/release-vscode-extension.yml`                                                         | Tag `v-vscode-*`                                                  | A vsix                                                                                                                           |
| Chrome extension   | `.github/workflows/release-chrome-extension.yml`                                                         | Tag `v-ext-*`                                                     | A packaged extension                                                                                                             |
| Signaling server   | `.github/workflows/deploy-signaling-server.yml` (disabled; not deployed until the founder says so, R-02) | When enabled: green CI on `main` (Railway); manual dispatch (Fly) | A Railway deployment from the service Dockerfile, skipped while the `RAILWAY_PUBLIC_URL` variable is unset; Fly only by dispatch |
| Background workers | Deployed with the web application                                                                        | Green CI on `main`                                                | Cron routes inside the one Next.js service                                                                                       |

The public Electron shell uses the hosted Web renderer by default. Its signed
installers and its arm64 and x64 zip update archives have a separate tag and
download stream from retained Tauri. Packaged macOS builds update in place:
`apps/desktop/electron/desktopAutoUpdate.ts` points Electron's `autoUpdater` at
the Squirrel feed `/api/releases/desktop-cloud/update/<arch>/<version>`, which
offers the newer release's archive for that architecture and offers nothing
while the `desktop_update` kill switch holds updates. Desktop Code additionally
requires a compatible installed CLI/app-server runtime when included in the
release envelope. A workflow definition does not establish a published
candidate or applied GitHub environment protection. The retained Tauri workflow
can publish release artifacts; that does not make it a second public Desktop
product.

### Where each surface stands on 2026-12-26

| Surface        | State                                                                                                                                                       | Evidence level and source                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Web            | Deployed by hand: the merge of pull request 732, migrations through 0486. Its database is recorded as paused                                                | Deployed; `scripts/config/production-migrations-applied.json`                                                                              |
| CLI            | `v-cli-0.0.1` published 2026-11-21 (six archives, signed manifest). `apps/cli/Cargo.toml` is at 0.0.11 with no tag; 0.0.11 is the next release (section 13) | Published, seen as GitHub release "Latest"; `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`; `docs/runbooks/cli-release.md` |
| VS Code        | Recorded as public on the Marketplace as a 0.0.1 Preview; the clean-profile install check has no evidence record                                            | `audit/decisions/founder-actions.md` (checked 2026-12-04); not re-read from the Marketplace                                                |
| Chrome         | `SURFACE_STATUS.chrome` says "Available now" while blocker 35 (the release evidence for the tagged ZIP) is open; the store's live state is unknown          | `apps/web/lib/surface-status.ts`; `audit/blockers/35-chrome-web-store-release-blockers.md`                                                 |
| Public Desktop | Never released; Coming soon. The tag run builds, verifies and publishes with no gate between, so the candidate is built without a tag first                 | `audit/blockers/38-desktop-public-release.md`                                                                                              |
| Mobile         | Coming soon; no store release is recorded in the repository                                                                                                 | `apps/web/lib/surface-status.ts`; `docs/runbooks/mobile-store-first-release.md`                                                            |

Background workers are the one that surprises people. Every scheduled job is a
cron route inside the web service rather than a standalone deployable, and
`apps/web/app/api/cron/deployable-components.json` is what makes each one
independently versioned anyway: a name, a role, a version with a changelog, the
queues it produces into or claims from, and what happens to work it holds when
a deployment replaces it mid-run. `deployable-components.test.ts` fails the
build on an unregistered route, an unknown queue, an unanswered in-flight
contract, or a version with no changelog entry.

## 2. Environments

[`infrastructure.md`](infrastructure.md), "The environments", lists every one with its status, its data and who
reaches it. For a release three facts matter:

- **Preview is made by hand.** Git deployments are off for every branch, so a pull request gets none.
- **Staging is switched off.** When enabled it is not decorative: `deploy-staging.yml` takes the same commit under the
  same exact-SHA CI gate, applies the pending migrations to a persistent staging database, probes the staging origin,
  and publishes a `staging-web` commit status that `deploy-production.yml` waits for. The two builds are not one
  artifact: staging builds with Vercel's preview environment, and production builds its own from the same source
  commit (`docs/development/ci-and-deploys.md`, "Staging tier"). Staging has no affected-surface filter, because a
  staging deploy a scope filter skipped would be a commit production could never promote.
- **So today nothing stands between `main` and production** except the CI runs of section 12 and the person who
  deploys.

## 3. Release ordering

1. CI goes green on the exact commit. Nothing downstream evaluates without it.
2. `deploy-staging.yml` applies pending migrations to staging, deploys, probes,
   and publishes `staging-web`.
3. `deploy-production.yml` selects the affected surfaces, waits for that
   status, verifies the migration ledger with `pnpm db:migrate -- verify`,
   deploys, verifies the serving path, and records the migration state the
   deployment serves.
4. Client surfaces are released independently, by tag. They are not ordered
   against the web deploy, which is why section 5 matters.

This is the order the workflows enforce when enabled. Today production is run by
hand (section 12), and the hand path differs from it in these ways:

- There is no staging step: no staging migration, staging deploy or `staging-web`
  status gates the promotion.
- The workflow never applies a migration to production; the hand path applies
  them, after the candidate is uploaded and before it is promoted (R-03).
- No `release-gate` job, `production-web` environment approval or automatic
  rollback on a failed step takes part; the operator reads the gate list, records
  the migration number in the watermark file and runs `pnpm db:migrate -- record`.
- The workflow verifies the ledger before it builds; the hand path verifies it
  after the apply and before the promote.

The production concurrency group is `production-surfaces` with
`cancel-in-progress: false`. Promotions queue rather than cancel, because a
cancelled run is not a failed run: `failure()` would be false and the rollback
step would never fire, leaving a rejected build promoted with nothing to revert
it.

## 4. Rollback ordering

Rollback is the reverse of deployment in one respect only: code goes back, the
database does not.

1. Roll the code back first. **Today** run
   `node scripts/release/rollback.mjs --reason "..."` from a laptop, because the workflow is disabled
   (`docs/runbooks/release-rollback.md`, "From a laptop"). When it is enabled, `workflow_dispatch` on `deploy-production.yml`
   with `rollback: true` and a required `rollback_reason` runs
   `scripts/release/rollback.mjs`, which resolves the last ready deployment
   before the one serving that production has served, requests the rollback, appends to the release audit
   trail, and then re-verifies the serving path. When the host does not say whether a build was ever live, the
   script stops and asks for the deployment by name.
2. Do not roll the database back. A migration that has run has run; the
   forward-fix is a new migration. `docs/runbooks/release-rollback.md` section
   "What the rollback does not do" is the authority on this.
3. Client surfaces do not roll back with the web. A published CLI, extension or
   store build is in users' hands, and the only remedy is a new version.

## 5. Compatibility expectations

**Database.** A migration must be safe against the code that is currently
serving, because staging and production run different commits for the length of
a promotion, and a rollback puts the previous commit back in front of the new
schema. That makes additive migrations the default and a destructive one a
two-release sequence. `pnpm db:migrate -- verify` runs in the production deploy
before anything is promoted, and the deployment records the migration state it
serves.

**Clients.** A released client is older than the server for as long as its users
take to update, and a mobile or desktop user may never update. The server
therefore cannot assume a client version. For a build that must stop being used,
`AGI_MINIMUM_CLIENT_VERSIONS` names the oldest build of the CLI, Chrome, VS Code or
Mobile that the server answers, and an older one is told to update (on main, not deployed;
`docs/standards/deprecation-policy.md`). Unset, every build is answered. `.github/workflows/cross-version-compatibility.yml`
is the part of this that is tested, and it is honest about its own limits: only
the CLI has a published predecessor to pair against, the cross-surface chain
needs a QA enterprise tenant that does not exist, and
`check-cross-version-matrix.mjs` fails if `.github/cross-version-matrix.json`
or `.github/cross-surface-e2e-chain.json` ever claims coverage it does not have.
The unreleased-pairs job fails on purpose, on a schedule, so the gap stays
visible.

## 6. Release channels and maturity

There is no stable/beta/canary channel split for the web application: one
deployment serves everyone. What varies per user is the feature, not the build.

`packages/contracts/types/src/model-catalog.ts` declares the maturity
vocabulary, `FEATURE_MATURITIES`, and `feature-registry.ts` gives every feature
a maturity plus, for anything not generally available, a `FeatureGovernance`
record naming its owner, exit criteria, kill switch, data migration, rollout
ring and support commitment. `FEATURE_MATURITY_LABELS` decides what a user is
shown: `Experimental`, `Beta`, `Deprecated`, and nothing at all for generally
available, because labelling everything is the same as labelling nothing.

Mobile carries its own release state in
`apps/mobile/src/features/release-state/mobileReleaseState.json`, because a
store build cannot be changed after submission.

Mobile Node tests and privacy release checks need a hash-pinned XML parser, set up once per checkout
(`docs/development/troubleshooting.md`, Mobile). CI prepares the same environment before those checks; validation never installs
dependencies and refuses an unavailable parser.

## 7. Approvals and credentials

Production deployment runs under the `production-web` GitHub environment, which
is where an approval requirement is configured if one is required; the workflow
itself adds no manual gate beyond the staging status and the CI gate. Every
production job checks that its protected Vercel contract variables are present
and fails rather than deploying without them.

No release credential is in this repository. Each one is a GitHub secret read by
the workflow that needs it:

| Surface         | Secrets it needs                                                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Web and sandbox | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_AUTOMATION_BYPASS_SECRET`                                          |
| Migrations      | `AGI_DATABASE_URL`, `NEON_DATABASE_URL`                                                                                          |
| CLI             | `SENTRY_DSN_CLI`; the signing key is on the owner's Mac                                                                          |
| Public Desktop  | None on GitHub; the certificate, the notary key and the store's key are on the owner's Mac                                       |
| Retained Tauri  | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `APPLE_CERTIFICATE`, `APPLE_API_KEY`                          |
| Mobile          | `EXPO_TOKEN`, `ASC_API_KEY_ID`, `ASC_API_KEY_ISSUER_ID`, `ASC_API_PRIVATE_KEY_BASE64`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_BASE64` |
| Incident paging | `PAGER_WEBHOOK_URL`                                                                                                              |

`scripts/check-action-pins.sh`, run by `.github/workflows/actions-pinned-check.yml`,
holds every action, GitHub's own included, to a full commit SHA, so a release
credential is never handed to a tag someone else can move.

## 8. Emergency and hotfix paths

There is no path that skips CI. A hotfix is an ordinary commit to `main` that
goes through the same gate, which is a deliberate choice: a build that skipped it is a build nobody can roll back to with
confidence. Plan for hours. One CI run can take about two hours (`docs/development/ci-and-deploys.md`,
"Merge queue", gives the measured figure), and a fix passes it on the pull request, in the queue and
on `main`. So roll back or use a kill switch first, then fix. Today a fix from `main` also cannot be built
for production on Vercel before the legal pages are settled (section 12).

What the emergency path actually is:

- **Serving the wrong thing.** Roll back, section 4. This is faster than any
  forward fix and needs no build.
- **A capability misbehaving.** The kill switch for that feature, from its
  `FeatureGovernance` record, through `/api/admin/feature-flags/kill-switches`.
  This changes behaviour without a deployment.
- **Actions itself down, or the deploy workflow disabled, as today.** `docs/runbooks/release-rollback.md` section "From a
  laptop, when Actions is the thing that is down" is the manual path, and it is
  the only sanctioned way to act outside a workflow run.

## 9. Failed-release recovery

A production deploy that fails its own verification triggers the rollback step
in the same run, which is why the concurrency group does not cancel. A deploy
that succeeds but serves the wrong commit is caught by the daily
`production-drift` alarm at 07:00 UTC, which asks the public apex which commit
it is serving and fails when that is not `main`. That alarm exists because a
promotion that never ran reports `skipped`, and GitHub does not alert on
skipped.

After any rollback, the release audit trail carries the row: who, when, from
which deployment to which, and the reason, written by `recordEvent` in
`scripts/release/rollback.mjs`. A rollback with no reason is refused before
anything is called.

## 10. Migration review

Every migration is reviewed before merge through the ordinary pull request, and
the guards that run on it are the review's teeth rather than a checklist:
`check-neon-migrations.mjs` enforces the numbering and the presence of a down
file, and `check-migration-dependencies.mjs` flags a column added to a widely
referenced table. `pnpm db:migrate -- verify` then runs again in the production
deploy against the real ledger.

The roll-forward plan for a migration is its down file plus the rule in
section 4: the down file exists so a staging mistake can be undone, and
production rolls forward. A migration whose down file cannot restore the data it
dropped is a migration that must be split into two releases, with the
destructive half landing only after the code that stopped reading the column is
serving.

## 11. What reaches `main` and what a release does not carry

`main` advances only through the merge queue. A pull request with a green `CI
complete` joins the queue, GitHub builds a `gh-readonly-queue/main/...` group
branch, `ci.yml` runs on it (`merge_group`), and on success `main` moves to the
group's merge commit, which then gets its ordinary `push` run. Only `push` runs on
`main` are lane baselines, release-gate passes or deploy triggers
(`docs/development/ci-and-deploys.md`, "Merge queue"). Documentation-only pull
requests start no `CI` run, so they cannot join the queue and merge through the
break-glass window in `.github/rulesets/README.md`.

The whole-repository agent-context indexes are not part of what merges or
deploys. Under decision E39 (`docs/decisions/2026-12-04-engineering-decisions.md`)
`docs/agent-context/generated/` is gitignored and rendered on demand, so a queue
group or an update-branch can no longer be made stale by another merge and no
release needs a regeneration commit. `pnpm check:agent-context-indexes` proves
the render runs and is not tracked.

Before a push, `pnpm remote:verify` mirrors the Linux CI lanes of one commit in
E2B sandboxes and `scripts/dev/remote-job.sh` runs one heavy command there
(`docs/development/remote-jobs.md`). It is a mirror run: it replaces no required
check, produces no baseline and gates no release.

## 12. Production web deploy by hand

Nothing here runs unless the founder asks for the deploy in that request
(AGENTS.md section 6; R-01 in `docs/decisions/2026-11-28-recorded-founder-instructions.md`).
The Vercel commands are the ones `deploy-production.yml` runs. Use the CLI version pinned there
(`npm install --global vercel@...` in that file): a comment in the workflow records that newer versions
failed while packaging. The hand deploys of 2026-12-21 used a newer one and worked, so a newer one is the
fallback and not the rule. The migration steps are owned by
`docs/runbooks/release-rollback.md`, "Deploying by hand: migrations first".

0. Export `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and `VERCEL_AUTOMATION_BYPASS_SECRET` (step 5 needs
   the last one); the founder holds them. A clean worktree has no `.vercel` folder, and the CLI finds the project
   through the first three. Read `/api/version` and write down its
   `deploymentId`: it is the way back. While that build still serves, set the rollback floor to it
   (`docs/runbooks/release-rollback.md`, "The rollback floor"; `RELEASE-ROLLBACK-FLOOR-UNSET-01`).
1. Start from a clean worktree at a `main` commit whose `CI`, `CodeQL analysis`,
   `Priority Level 1 tests` and `Security scanning` push runs are green
   (`scripts/config/deploy-gates.json`).
2. `vercel pull --yes --environment=production`, then `vercel build --prod`. If it stops by itself, see
   "When the build stops at the legal pages" below.
3. Upload the candidate without promoting it:
   `vercel deploy --prebuilt --prod --skip-domain --archive=tgz`. R-03 puts this
   before any migration, so no migration is applied for code that does not build.
   Add `--env AGI_RELEASE_SHA=<the commit>`: the hand deploys of 2026-12-21 (CLI 69,
   from a git worktree) sent no git metadata, so without it `/api/version` reports
   commit "unknown" and `scripts/verify-deployment.mjs <url> <commit>` fails.
4. Apply pending migrations. `vercel pull` exports nothing, so read the production address with
   `neonctl connection-string` into `AGI_DATABASE_URL` without printing it (D-2026-12-03-02). The runner takes
   `AGI_DATABASE_URL`, then `DATABASE_URL`, then `NEON_DATABASE_URL`. Run `pnpm db:migrate -- status` first. Its first
   line names the host and the database it reached, without the login: go on only when that is production's, and when
   the pending files are exactly the ones you expect.
   Then `pnpm db:migrate -- apply --target production --confirm-production`, then
   `pnpm db:migrate -- verify`. `apply` refuses an address on this computer, and a database whose newest applied
   migration is not the one in `scripts/config/production-migrations-applied.json`; the runbook says when to add
   `--record-differs`. Code that reads a migration's schema must not serve before this step. Today 0487 and later are
   waiting: without 0488, tool, task and Deep Research turns fail; without 0489 no feedback is stored; without 0490 no
   account deletion finishes; without 0494 a search of files fails; without 0496 live voice does not start. The whole
   list is in `docs/runbooks/release-rollback.md`. D-2026-12-03-02
   replaced the backup-branch step of R-03 and D-2026-12-02-17: no backup or
   rehearsal branch is created unless the founder asks for one.
   Record the new number in `scripts/config/production-migrations-applied.json`
   at this step and commit it (`git log` on that file shows how earlier deploys did it).
5. Probe the candidate on its own URL. The project's protection answers 401 there without the bypass header;
   that 401 is Vercel's login and not our app:

   ```sh
   curl -sS -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" <url>/api/health
   curl -sS -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" <url>/api/version
   ```

   Both must answer 200. At `/api/version` the commit must be the one you deploy, and `migration.sequence`
   the number of the newest migration.

6. `vercel promote <url> --yes`. Then run `node scripts/verify-deployment.mjs https://agiworkforce.com <commit>`
   and read `/api/version`. If either is wrong: `docs/runbooks/release-rollback.md`, "From a laptop".

7. Record what production now serves, or `/admin/releases` shows a mismatch:

   ```sh
   pnpm db:migrate -- record --surface web --commit <the full commit> \
     --target production --confirm-production --deployment-ref <the deployment's address>
   unset AGI_DATABASE_URL
   ```

Evidence level of this section: the commands are read from the workflow and the
runbook. The repository records what each hand deploy applied to the database, not
a log of its steps.

### When the build stops at the legal pages

The legal pages name Vercel and Neon since 2027-01-01. For the move to our own machine they will say that the app and
its database run on our own server, which is untrue while Vercel serves them. So `apps/web/scripts/build-with-chat.sh`, the build command in `vercel.json`, first runs
`apps/web/scripts/check-hosting-disclosure.mjs`. A production build on Vercel ends there, by hand and in
`deploy-production.yml` alike. A build passes when Vercel names it preview or development, and outside Vercel. A build
on Vercel without a named environment counts as production.

- **How you see it.** Before Next.js starts, the build prints "This is a production build on Vercel, and the legal
  pages say the app and its database run on our own server" and ends with an error. Nothing was built, so there is
  nothing to upload, and production is unchanged.
- **How to resolve it.** The founder chooses one of two ways. Move the service first (`docs/MAC_STUDIO_SETUP.md`);
  our own machine builds without this stop. Or put back the hosting wording that names Vercel and Neon, with a
  new date and policy version, and build again. That is legal text: the Legal/compliance role writes it, for every
  page that `docs/compliance/policy-versions.json` says must not ship before the move.
- **What it does not check.** It reads one page, `apps/web/app/subprocessors/page.tsx`, and looks for its section on
  our own server (`OWN_SERVER_CLAUSE`). When it passes, read the other pages yourself. Do not remove the check
  to get a build through.

### The artifact address

The steps above do not deploy the artifact sandbox, and today nothing else does. It needs a deploy only when
`infrastructure/sandbox` changed. The steps are the `deploy-sandbox` job of `deploy-production.yml`, for
the host Vercel: take the project from `infrastructure/sandbox/deploy-target.json` and not from the web project's
variables, copy the folder to a place outside any Git worktree, run `infrastructure/sandbox/configure.mjs` on the
copy, remove the build files the job removes, then `vercel pull`, `vercel build --prod` and
`vercel deploy --prebuilt --prod --archive=tgz` there, and compare the headers of the public address with the copy's `vercel.json`. No hand run is
recorded. The move to Cloudflare is `docs/runbooks/artifact-sandbox-cloudflare.md`.

## 13. CLI release pipeline

`.github/workflows/release-cli.yml` runs on a `v-cli-<semver>` tag equal to the
`[package]` version in `apps/cli/Cargo.toml`. It validates the source, builds six
archives, smokes three of them and stops; it holds no key. On the owner's Mac
`scripts/release/publish-cli-local.sh` gives the macOS programs the company's Developer ID signature, has
Apple check them, signs `SHA256SUMS` with the pinned P-256 key, has the workflow's `attest` job add the
Sigstore signature after the owner's approval in `cli-release`, and publishes to the downloads address
(D-2026-12-30-01, `docs/runbooks/cli-release.md`). Windows programs carry no platform signature; the signed
manifest is the integrity check.

State on 2026-12-26: `v-cli-0.0.1` was published on 2026-11-21 by a green tag run,
and is the only published release. `apps/cli/Cargo.toml` has been
at 0.0.11 since 2026-12-04 with no tag, so 0.0.11 is the
next release. 0.0.1 predates the fix tracked in
`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md` and should not be
announced; the Desktop installer compiles the CLI from its own tagged commit, so
a Desktop release waits on the same CLI fixes. The tag push and the two approvals
are founder actions.

## 14. Open recovery gaps

Recovery is documented in the runbooks and is not yet proven to a published
objective. The open gaps are recorded, not covered here:

- `audit/blockers/31-database-backup-restore-open-gaps.md`: no published RPO or
  RTO; the backup bucket and object versioning are not provisioned; restore
  replay of erasures is not asserted in CI; only Neon has been rehearsed.
- `audit/blockers/32-incident-response-open-gaps.md`: no pager vendor, no
  external uptime monitor, the on-call rotation may be empty.
- `audit/blockers/33-release-rollback-open-gaps.md`: the rollback target is
  Vercel's, and the audit write is best effort when the database is the outage.
  `scripts/config/rollback-floor.json` is `{"web": null}`, so no floor is
  enforced until the step in `docs/runbooks/release-rollback.md`, "The rollback floor", is done.
- `audit/blockers/34-business-continuity-open-gaps.md`: no declared RPO or RTO,
  Neon point-in-time recovery drilled once and never timed as a full recovery, no
  second region or provider, no 24/7 on-call.

Two release-path alarms depend on these: `production-drift` does not run while
`deploy-production.yml` is disabled, and the weekly `Rollback Drill` fails with a
NOT RUN line until its read-only audit credential can be created safely
(`CI-ROLLBACK-DRILL-CONFIG-MISSING-01`; `docs/development/ci-and-deploys.md`).
